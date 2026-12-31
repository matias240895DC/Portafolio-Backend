import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

@Schema({ timestamps: true })
export class Comment extends Document {
  @ApiProperty()
  @Prop({ required: true })
  name: string;

  @ApiProperty()
  @Prop({ required: true })
  content: string;

  // Optional so comments created before ratings existed remain valid.
  @ApiProperty({ required: false, minimum: 1, maximum: 5 })
  @Prop({ type: Number, min: 1, max: 5 })
  rating?: number;

  @ApiProperty()
  @Prop({ type: Types.ObjectId, ref: 'Project', required: true })
  projectId: Types.ObjectId;
}

export const CommentSchema = SchemaFactory.createForClass(Comment);
