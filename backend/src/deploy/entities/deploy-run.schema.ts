import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type DeployRunStatus = 'running' | 'success' | 'failed';

@Schema({ timestamps: true })
export class DeployRun extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Project', required: true, index: true })
  projectId: Types.ObjectId;

  @Prop({ required: true })
  projectName: string;

  @Prop({ required: true, enum: ['backend', 'frontend'] })
  type: 'backend' | 'frontend';

  @Prop({ required: true, enum: ['running', 'success', 'failed'], default: 'running' })
  status: DeployRunStatus;

  @Prop({ default: '' })
  repoPath: string;

  @Prop({ default: '' })
  webPath: string;

  @Prop({ default: '' })
  log: string;

  @Prop({ default: '', index: true })
  host: string;

  @Prop()
  startedAt: Date;

  @Prop()
  finishedAt: Date;
}

export const DeployRunSchema = SchemaFactory.createForClass(DeployRun);
