import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Project, ProjectSchema } from '../projects/entities/project.schema';
import { DeployController } from './deploy.controller';
import { DeployService } from './deploy.service';
import { DeployRun, DeployRunSchema } from './entities/deploy-run.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Project.name, schema: ProjectSchema },
      { name: DeployRun.name, schema: DeployRunSchema }
    ])
  ],
  controllers: [DeployController],
  providers: [DeployService]
})
export class DeployModule {}
