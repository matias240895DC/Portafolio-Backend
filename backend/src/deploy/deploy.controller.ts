import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DeployService } from './deploy.service';

@ApiTags('deploy')
@Controller('deploy')
export class DeployController {
  constructor(private readonly deployService: DeployService) {}

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deploy enabled flag' })
  status() {
    return this.deployService.getStatus();
  }

  @Get(':id/logs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deploy log by deploy id or latest log by project id' })
  logs(@Param('id') id: string) {
    return this.deployService.getLogs(id);
  }

  @Post(':projectId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start a project deploy using saved paths' })
  start(@Param('projectId') projectId: string, @Body() body: { type?: string }) {
    return this.deployService.start(projectId, body?.type);
  }
}
