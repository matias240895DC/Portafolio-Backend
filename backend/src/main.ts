import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { join } from 'path';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const logger = new Logger('Bootstrap');

  // Global Prefix
  app.setGlobalPrefix('api');

  // Serve static files from the uploads directory
  try {
    app.useStaticAssets(join(__dirname, '..', 'uploads'), {
      prefix: '/api/uploads/',
    });
  } catch (e) {
    logger.warn('Uploads directory not found');
  }

  const configService = app.get(ConfigService);

  // CORS: accepts "https://a.com,https://b.com" or ["https://a.com","https://b.com"]
  const corsOrigins = (configService.get<string>('CORS_ORIGINS') || '')
    .split(',')
    .map((origin) => origin.replace(/[\[\]"'\s]/g, '').replace(/\/+$/, ''))
    .filter(Boolean);

  if (!corsOrigins.length) {
    logger.warn('CORS_ORIGINS is empty: cross-origin requests will be blocked');
  }

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('Portfolio API')
    .setDescription('Full-stack Portfolio Backend API Documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = configService.get<number>('PORT') || 3000;
  const host = configService.get<string>('HOST') || 'localhost';
  const externalUrl = configService.get<string>('RENDER_EXTERNAL_URL');

  await app.listen(port);

  if (externalUrl) {
    logger.log(`Application is live at: ${externalUrl}`);
    logger.log(`Health check: ${externalUrl}/api/health`);
  } else {
    logger.log(`Application is running on: http://${host}:${port}/api`);
    logger.log(`Health check: http://${host}:${port}/api/health`);
  }
}
bootstrap();
