import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Project } from './entities/project.schema';
import { Comment } from './entities/comment.schema';
import { encrypt, decrypt } from '../utils/encryption.util';
import { validateProjectDeployPaths } from '../deploy/deploy-paths';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectModel(Project.name) private projectModel: Model<Project>,
    @InjectModel(Comment.name) private commentModel: Model<Comment>
  ) {}

  private async checkUniqueness(data: any, id?: string) {
    const fields = ['name', 'githubUrl', 'swaggerUrl', 'deployUrl'];
    for (const field of fields) {
      if (data[field]) {
        const query: any = { [field]: data[field] };
        if (id) query._id = { $ne: id };
        
        const existing = await this.projectModel.findOne(query).exec();
        if (existing) {
          const fieldLabels: any = {
            name: 'nombre',
            githubUrl: 'URL de GitHub',
            swaggerUrl: 'URL de Swagger',
            deployUrl: 'URL de Deploy'
          };
          throw new ConflictException(`El ${fieldLabels[field]} "${data[field]}" ya se encuentra registrado`);
        }
      }
    }
  }

  private applyDeployPaths(data: any, required: boolean) {
    const hasDeployData =
      data.deployType ||
      data.deployRepoPath ||
      data.deployWebPath ||
      data.deployBackendRepoPath ||
      data.deployFrontendRepoPath;
    if (!hasDeployData && !required) return;

    const type = data.deployType === 'frontend' ? 'frontend' : data.deployType === 'backend' ? 'backend' : '';
    if (!type && (data.deployRepoPath || data.deployBackendRepoPath || data.deployFrontendRepoPath || data.deployWebPath)) {
      validateProjectDeployPaths(data.deployType, data.deployRepoPath, data.deployWebPath, true);
    }
    const legacyRepo = (data.deployRepoPath || '').trim();
    const backendRepo = (data.deployBackendRepoPath ?? (type === 'backend' ? legacyRepo : '')).trim();
    const frontendRepo = (data.deployFrontendRepoPath ?? (type === 'frontend' ? legacyRepo : '')).trim();
    const webPath = (data.deployWebPath || '').trim();

    const backend = validateProjectDeployPaths('backend', backendRepo, '', type === 'backend' && required);
    const frontend = validateProjectDeployPaths(
      'frontend',
      frontendRepo,
      webPath,
      type === 'frontend' && required
    );

    data.deployType = type;
    data.deployBackendRepoPath = backend.repoPath;
    data.deployFrontendRepoPath = frontend.repoPath;
    data.deployWebPath = frontend.webPath;
    data.deployRepoPath = type === 'frontend' ? frontend.repoPath : backend.repoPath;
  }

  private hideDeployPaths(project: any) {
    delete project.deployRepoPath;
    delete project.deployBackendRepoPath;
    delete project.deployFrontendRepoPath;
    delete project.deployWebPath;
    delete project.deployType;
    return project;
  }

  /** Average of the stars left in comments, keyed by project id. */
  private async getRatingStats(projectId?: string) {
    // projectId may be stored as a string or an ObjectId, so group on its text form.
    const pipeline: any[] = [
      { $match: { rating: { $gte: 1, $lte: 5 } } },
      { $group: { _id: { $toString: '$projectId' }, average: { $avg: '$rating' }, count: { $sum: 1 } } }
    ];
    if (projectId) pipeline.push({ $match: { _id: projectId } });

    const rows = await this.commentModel.aggregate(pipeline).exec();
    return new Map<string, { ratingAverage: number; ratingCount: number }>(
      rows.map(row => [row._id, {
        ratingAverage: Math.round(row.average * 10) / 10,
        ratingCount: row.count
      }])
    );
  }

  private withRatingStats(project: any, stats: Map<string, { ratingAverage: number; ratingCount: number }>) {
    return { ...project, ...(stats.get(String(project._id)) || { ratingAverage: null, ratingCount: 0 }) };
  }

  async create(createProjectDto: any) {
    if (createProjectDto.envVariables) {
      createProjectDto.envVariables = encrypt(createProjectDto.envVariables);
    }
    this.applyDeployPaths(createProjectDto, false);
    await this.checkUniqueness(createProjectDto);
    const createdProject = new this.projectModel(createProjectDto);
    return createdProject.save();
  }

  async findAll() {
    // Public findAll should NOT return envVariables
    const projects = await this.projectModel
      .find()
      .select('-envVariables -deployRepoPath -deployBackendRepoPath -deployFrontendRepoPath -deployWebPath -deployType')
      .populate('stacks')
      .exec();
    const stats = await this.getRatingStats();
    return projects.map(project => this.withRatingStats(project.toObject(), stats));
  }

  async findAllForAdmin() {
    const projects = await this.projectModel
      .find()
      .select('-envVariables')
      .populate('stacks')
      .exec();
    const stats = await this.getRatingStats();
    return projects.map(project => this.withRatingStats(project.toObject(), stats));
  }

  async findOne(id: string, isForAdmin: boolean = false) {
    const project = await this.projectModel.findById(id).populate('stacks').exec();
    if (!project) throw new NotFoundException(`Project with ID ${id} not found`);
    
    // Convert to plain object to modify
    const projectObj = project.toObject();
    
    if (isForAdmin && projectObj.envVariables) {
      projectObj.envVariables = decrypt(projectObj.envVariables);
    } else     if (!isForAdmin) {
      delete projectObj.envVariables; // Never leak secret to public
      this.hideDeployPaths(projectObj);
    }
    
    return this.withRatingStats(projectObj, await this.getRatingStats(String(projectObj._id)));
  }

  async update(id: string, updateProjectDto: any) {
    if (updateProjectDto.envVariables) {
      updateProjectDto.envVariables = encrypt(updateProjectDto.envVariables);
    }
    if (
      updateProjectDto.deployType !== undefined ||
      updateProjectDto.deployRepoPath !== undefined ||
      updateProjectDto.deployBackendRepoPath !== undefined ||
      updateProjectDto.deployFrontendRepoPath !== undefined ||
      updateProjectDto.deployWebPath !== undefined
    ) {
      this.applyDeployPaths(updateProjectDto, false);
    }
    await this.checkUniqueness(updateProjectDto, id);
    const updatedProject = await this.projectModel
      .findByIdAndUpdate(id, updateProjectDto, { returnDocument: 'after' })
      .populate('stacks')
      .exec();
    if (!updatedProject) throw new NotFoundException(`Project with ID ${id} not found`);
    return updatedProject;
  }

  async remove(id: string) {
    const deletedProject = await this.projectModel.findByIdAndDelete(id).exec();
    if (!deletedProject) throw new NotFoundException(`Project with ID ${id} not found`);
    // Also delete comments for this project
    await this.commentModel.deleteMany({ projectId: id }).exec();
    return deletedProject;
  }

  async like(id: string) {
    return this.projectModel.findByIdAndUpdate(id, { $inc: { likes: 1 } }, { new: true }).exec();
  }

  async addComment(projectId: string, data: any) {
    const { name, content, rating } = data || {};
    // Rating stays optional on the API for clients that predate this feature.
    if (rating !== undefined && rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) {
      throw new BadRequestException('La valoración debe ser un número entero entre 1 y 5');
    }
    const comment = new this.commentModel({ name, content, rating: rating ?? undefined, projectId });
    return comment.save();
  }

  async getComments(projectId: string) {
    return this.commentModel.find({ projectId }).sort({ createdAt: -1 }).exec();
  }

  async removeComment(commentId: string) {
    return this.commentModel.findByIdAndDelete(commentId).exec();
  }

  async findAllComments() {
    return this.commentModel.find().populate('projectId', 'name').sort({ createdAt: -1 }).exec();
  }
}
