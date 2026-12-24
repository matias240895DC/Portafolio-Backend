import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Model, Types } from 'mongoose';
import { Project } from '../projects/entities/project.schema';
import {
  resolveBackendDirs,
  resolveFrontendDirs,
  validateProjectDeployPaths
} from './deploy-paths';
import { DeployRun } from './entities/deploy-run.schema';

const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;
const DEPLOY_TIMEOUT_MS = 40 * 60 * 1000;
const PM2_PROCESS = 'portafolio-backend';

@Injectable()
export class DeployService implements OnModuleInit {
  private readonly logger = new Logger(DeployService.name);
  private readonly locks = new Set<string>();
  private readonly logWrites = new Map<string, Promise<void>>();

  constructor(
    private readonly config: ConfigService,
    @InjectModel(Project.name) private readonly projectModel: Model<Project>,
    @InjectModel(DeployRun.name) private readonly deployRunModel: Model<DeployRun>
  ) {}

  async onModuleInit() {
    // Other instances (Render, local dev) share this database; only clean runs started on this machine.
    const stale = await this.deployRunModel.find({ status: 'running', host: os.hostname() }).exec();
    for (const run of stale) {
      run.status = 'failed';
      run.finishedAt = new Date();
      run.log = `${run.log || ''}Deploy interrumpido por reinicio del backend.\n`;
      await run.save();
    }
  }

  get enabled(): boolean {
    const flag = (this.config.get<string>('DEPLOY_ENABLED') || '').toLowerCase();
    return flag === 'true' || flag === '1';
  }

  getStatus() {
    return {
      enabled: this.enabled,
      running: this.locks.size > 0
    };
  }

  async start(projectId: string, requestedType?: string) {
    if (!this.enabled) {
      throw new ForbiddenException('Deploy deshabilitado. DEPLOY_ENABLED debe ser true.');
    }
    if (requestedType && requestedType !== 'backend' && requestedType !== 'frontend') {
      throw new BadRequestException('El tipo de deploy tiene que ser backend o frontend.');
    }
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Proyecto no encontrado.');
    }
    if (this.locks.has(projectId)) {
      throw new ConflictException('Ya hay un deploy en curso para este proyecto.');
    }
    this.locks.add(projectId);

    try {
      const project = await this.projectModel.findById(projectId).exec();
      if (!project) {
        throw new NotFoundException('Proyecto no encontrado.');
      }

      const type = requestedType === 'frontend' || requestedType === 'backend'
        ? requestedType
        : project.deployType;
      const repoPath = type === 'frontend'
        ? (project.deployFrontendRepoPath || (project.deployType === 'frontend' ? project.deployRepoPath : ''))
        : (project.deployBackendRepoPath || (project.deployType === 'backend' ? project.deployRepoPath : ''));
      const paths = validateProjectDeployPaths(
        type,
        repoPath,
        type === 'frontend' ? project.deployWebPath : '',
        true
      );

      await this.assertNotRunning(projectId);

      const run = await this.deployRunModel.create({
        projectId: project._id,
        projectName: project.name,
        type: paths.type,
        status: 'running',
        host: os.hostname(),
        repoPath: paths.repoPath,
        webPath: paths.webPath,
        log: '',
        startedAt: new Date()
      });

      this.execute(run._id.toString(), projectId, paths)
        .catch((error) => {
          this.logger.error(`Deploy ${run._id} falló: ${error?.message || error}`);
        })
        .finally(() => this.locks.delete(projectId));

      return this.toPublic(run);
    } catch (error) {
      this.locks.delete(projectId);
      throw error;
    }
  }

  async getLogs(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Deploy no encontrado.');
    }

    const byId = await this.deployRunModel.findById(id).exec();
    if (byId) return this.toPublic(byId);

    const latest = await this.deployRunModel
      .findOne({ projectId: id })
      .sort({ startedAt: -1 })
      .exec();
    if (!latest) {
      throw new NotFoundException('Todavía no hay deploys para este proyecto.');
    }
    return this.toPublic(latest);
  }

  private async assertNotRunning(projectId: string) {
    const running = await this.deployRunModel.findOne({ projectId, status: 'running' }).exec();
    if (!running) return;

    const started = running.startedAt ? new Date(running.startedAt).getTime() : 0;
    if (started && Date.now() - started > DEPLOY_TIMEOUT_MS) {
      running.status = 'failed';
      running.finishedAt = new Date();
      running.log = `${running.log || ''}\nDeploy marcado como fallido por timeout.`.trim();
      await running.save();
      return;
    }

    throw new ConflictException('Ya hay un deploy en curso para este proyecto.');
  }

  private async execute(
    runId: string,
    projectId: string,
    paths: { type: 'backend' | 'frontend'; repoPath: string; webPath: string }
  ) {
    const started = Date.now();
    const append = (text: string) => this.appendLog(runId, text);

    try {
      await append(`Iniciando deploy ${paths.type}`);
      await append(`Repo: ${paths.repoPath}`);
      if (paths.webPath) await append(`Web: ${paths.webPath}`);

      if (paths.type === 'backend') {
        await this.deployBackend(paths.repoPath, append, started);
        await this.finish(runId, 'success', 'Deploy de backend finalizado. PM2 se reinicia ahora.');
        this.schedulePm2Restart();
      } else {
        await this.deployFrontend(paths.repoPath, paths.webPath, append, started);
        await this.finish(runId, 'success', 'Deploy de frontend finalizado.');
      }
    } catch (error: any) {
      await append(`ERROR: ${error?.message || error}`);
      await this.finish(runId, 'failed', 'Deploy fallido.');
    }
  }

  private async deployBackend(
    repoPath: string,
    append: (text: string) => Promise<void>,
    started: number
  ) {
    const { gitRoot, appDir } = resolveBackendDirs(repoPath);
    this.assertDeployTime(started);
      await append(`# cwd: ${gitRoot}`);
      await this.runCommand('git', ['-C', gitRoot, 'pull'], gitRoot, append, started);
      this.assertAppDir(appDir);
      await append(`# cwd: ${appDir}`);
      await this.runCommand('npm', ['install', '--include=dev'], appDir, append, started);
      await this.runCommand('npm', ['run', 'build'], appDir, append, started);
  }

  private async deployFrontend(
    repoPath: string,
    webPath: string,
    append: (text: string) => Promise<void>,
    started: number
  ) {
    this.assertDeployTime(started);
    const { gitRoot, appDir } = resolveFrontendDirs(repoPath);
    if (!fs.existsSync(appDir)) {
      throw new Error(`No existe la ruta del frontend: ${appDir}`);
    }
    await append(`# cwd: ${gitRoot}`);
    await this.runCommand('git', ['-C', gitRoot, 'pull'], gitRoot, append, started);
    await append(`# cwd: ${appDir}`);
    await this.runCommand('npm', ['install', '--include=dev'], appDir, append, started);
    await this.runCommand('npx', ['ng', 'build', '--configuration', 'production'], appDir, append, started);

    const browserDist = this.findBrowserDist(appDir);
    if (!fs.existsSync(webPath)) {
      throw new Error(`No existe la ruta web: ${webPath}`);
    }

    await append(`$ rsync -a --delete ${browserDist}/ ${webPath}/`);
    try {
      await this.runCommand(
        'rsync',
        ['-a', '--delete', `${browserDist}/`, `${webPath}/`],
        repoPath,
        append,
        started,
        false
      );
    } catch (error: any) {
      if (!String(error?.message || '').includes('ENOENT') && error?.code !== 'ENOENT') {
        throw error;
      }
      await append('rsync no está disponible. Se reemplaza el contenido de la carpeta web.');
      this.replaceWebContents(browserDist, webPath);
    }
    await append(`Frontend publicado en ${webPath}`);
  }

  private schedulePm2Restart() {
    const child = spawn('pm2', ['restart', PM2_PROCESS, '--update-env'], {
      detached: true,
      stdio: 'ignore',
      shell: false
    });
    child.unref();
  }

  private runCommand(
    command: string,
    args: string[],
    cwd: string,
    append: (text: string) => Promise<void>,
    started: number,
    logCommand = true
  ): Promise<void> {
    this.assertDeployTime(started);
    if (!fs.existsSync(cwd)) {
      return Promise.reject(new Error(`No existe la carpeta: ${cwd}`));
    }

    return new Promise((resolve, reject) => {
      const printable = [command, ...args].join(' ');
      const startLog = logCommand ? append(`$ ${printable}`) : Promise.resolve();

      startLog.then(() => {
        const child: ChildProcess = spawn(command, args, {
          cwd,
          shell: false,
          env: { ...process.env, NG_CLI_ANALYTICS: 'false' }
        });

        let settled = false;
        const remaining = Math.max(1000, DEPLOY_TIMEOUT_MS - (Date.now() - started));
        const timeoutMs = Math.min(COMMAND_TIMEOUT_MS, remaining);
        const timer = setTimeout(() => {
          child.kill('SIGTERM');
          setTimeout(() => child.kill('SIGKILL'), 5000);
          const reason = timeoutMs < COMMAND_TIMEOUT_MS
            ? `Timeout del deploy: ${printable}`
            : `Timeout de 10 minutos: ${printable}`;
          finish(new Error(reason));
        }, timeoutMs);

        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (error) reject(error);
          else resolve();
        };

        const push = (chunk: Buffer, prefix = '') => {
          const lines = String(chunk).split(/\r?\n/).filter(Boolean);
          lines.forEach((line) => {
            append(`${prefix}${line}`).catch(() => undefined);
          });
        };

        child.stdout?.on('data', (buf) => push(buf));
        child.stderr?.on('data', (buf) => push(buf));
        child.on('error', (error: NodeJS.ErrnoException) => {
          error.message = error.code === 'ENOENT'
            ? `ENOENT: no se encontró ${command}`
            : error.message;
          finish(error);
        });
        child.on('close', (code) => {
          if (code === 0) finish();
          else finish(new Error(`${printable} salió con código ${code}`));
        });
      }).catch(reject);
    });
  }

  private findBrowserDist(repoPath: string): string {
    const distRoot = path.join(repoPath, 'dist');
    if (!fs.existsSync(distRoot)) {
      throw new Error(`No se encontró dist/ en ${repoPath}`);
    }
    const matches = fs.readdirSync(distRoot)
      .map((name) => path.join(distRoot, name, 'browser'))
      .filter((candidate) => fs.existsSync(path.join(candidate, 'index.html')));
    if (matches.length !== 1) {
      throw new Error('No se encontró un único build en dist/<proyecto>/browser/.');
    }
    return matches[0];
  }

  private replaceWebContents(source: string, webPath: string) {
    for (const name of fs.readdirSync(webPath)) {
      fs.rmSync(path.join(webPath, name), { recursive: true, force: true });
    }
    fs.cpSync(source, webPath, { recursive: true });
  }

  private assertAppDir(appDir: string) {
    if (!fs.existsSync(path.join(appDir, 'package.json'))) {
      throw new Error(`No se encontró package.json en ${appDir}`);
    }
  }

  private assertDeployTime(started: number) {
    if (Date.now() - started > DEPLOY_TIMEOUT_MS) {
      throw new Error('El deploy superó el tiempo máximo.');
    }
  }

  private appendLog(runId: string, text: string): Promise<void> {
    const previous = this.logWrites.get(runId) || Promise.resolve();
    const next = previous.then(async () => {
      const run = await this.deployRunModel.findById(runId).exec();
      if (!run) return;
      run.log = `${run.log || ''}${text}\n`;
      await run.save();
    }).catch((error) => {
      this.logger.error(`No se pudo guardar el log: ${error?.message || error}`);
    });
    this.logWrites.set(runId, next);
    return next;
  }

  private async finish(runId: string, status: 'success' | 'failed', message: string) {
    await this.appendLog(runId, message);
    await this.logWrites.get(runId);
    await this.deployRunModel.updateOne(
      { _id: runId },
      { $set: { status, finishedAt: new Date() } }
    ).exec();
    this.logWrites.delete(runId);
  }

  private toPublic(run: DeployRun) {
    return {
      id: run._id,
      projectId: run.projectId,
      projectName: run.projectName,
      type: run.type,
      status: run.status,
      repoPath: run.repoPath,
      webPath: run.webPath,
      log: run.log,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt
    };
  }
}
