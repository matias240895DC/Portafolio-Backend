import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export const DEPLOY_APPS_ROOT = '/root/apps';
export const DEPLOY_WEB_ROOT = '/var/www';

export type DeployProjectType = 'backend' | 'frontend';

export function normalizeDeployPath(value: string): string {
  return (value || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
}

export function assertPathInsideRoot(value: string, root: string, label: string): string {
  const normalized = normalizeDeployPath(value);
  if (!normalized) {
    throw new BadRequestException(`${label} vacía.`);
  }
  if (!normalized.startsWith('/')) {
    throw new BadRequestException(`${label} debe ser una ruta absoluta.`);
  }
  if (normalized.split('/').includes('..') || normalized.includes('\0')) {
    throw new BadRequestException(`${label} contiene una ruta no permitida.`);
  }
  if (/[^A-Za-z0-9/_\-.]/.test(normalized)) {
    throw new BadRequestException(`${label} contiene caracteres no permitidos.`);
  }

  const resolved = path.posix.resolve(normalized);
  if (resolved !== root && !resolved.startsWith(`${root}/`)) {
    throw new BadRequestException(`${label} debe estar dentro de ${root}.`);
  }

  if (process.platform === 'linux' && fs.existsSync(resolved)) {
    const real = fs.realpathSync(resolved).replace(/\\/g, '/');
    if (real !== root && !real.startsWith(`${root}/`)) {
      throw new BadRequestException(`${label} resuelve fuera de ${root}.`);
    }
    return real;
  }

  return resolved;
}

export function validateProjectDeployPaths(
  type: string | undefined,
  repoPath: string | undefined,
  webPath: string | undefined,
  required: boolean
): { type: DeployProjectType; repoPath: string; webPath: string } {
  const deployType = type === 'frontend' ? 'frontend' : type === 'backend' ? 'backend' : null;
  if (!deployType) {
    if (!required && !repoPath && !webPath && !type) {
      return { type: 'backend', repoPath: '', webPath: '' };
    }
    throw new BadRequestException('Elegí el tipo de proyecto: Backend o Frontend.');
  }

  const repo = (repoPath || '').trim();
  const web = (webPath || '').trim();

  if (!required && !repo && !web) {
    return { type: deployType, repoPath: '', webPath: '' };
  }

  if (!repo) {
    throw new BadRequestException('Completá la ruta del repo en el VPS.');
  }

  const safeRepo = assertPathInsideRoot(repo, DEPLOY_APPS_ROOT, 'Ruta del repo');

  if (deployType === 'frontend') {
    if (!web) {
      throw new BadRequestException('Un frontend necesita la ruta web de Nginx.');
    }
    const safeWeb = assertPathInsideRoot(web, DEPLOY_WEB_ROOT, 'Ruta web');
    if (safeWeb === DEPLOY_WEB_ROOT) {
      throw new BadRequestException('La ruta web no puede ser /var/www.');
    }
    return { type: deployType, repoPath: safeRepo, webPath: safeWeb };
  }

  if (web) {
    const safeWeb = assertPathInsideRoot(web, DEPLOY_WEB_ROOT, 'Ruta web');
    return { type: deployType, repoPath: safeRepo, webPath: safeWeb };
  }

  return { type: deployType, repoPath: safeRepo, webPath: '' };
}

export function resolveFrontendDirs(repoPath: string): { gitRoot: string; appDir: string } {
  const clean = normalizeDeployPath(repoPath);
  let gitRoot = clean;
  let appDir = clean;

  if (clean.endsWith('/frontend')) {
    gitRoot = path.posix.dirname(clean);
    appDir = clean;
  } else if (
    !fs.existsSync(path.join(clean, 'angular.json')) &&
    fs.existsSync(path.join(clean, 'frontend', 'angular.json'))
  ) {
    appDir = `${clean}/frontend`;
  }

  if (!fs.existsSync(path.join(gitRoot, '.git')) && fs.existsSync(path.join(path.posix.dirname(gitRoot), '.git'))) {
    gitRoot = path.posix.dirname(gitRoot);
  }

  return { gitRoot, appDir };
}

export function resolveBackendDirs(repoPath: string): { gitRoot: string; appDir: string } {
  if (repoPath.endsWith('/backend')) {
    return { gitRoot: path.posix.dirname(repoPath), appDir: repoPath };
  }
  return { gitRoot: repoPath, appDir: `${repoPath}/backend` };
}
