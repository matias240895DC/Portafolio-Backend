export type ProjectStatus = 'Finalizado' | 'En desarrollo' | 'Experimental';
export type ProjectCategory = 'Frontend' | 'Backend' | 'Full Stack' | 'SaaS' | 'Herramienta' | 'Proyecto';
export type SortMode = 'recent' | 'popular' | 'ranking';

export interface ProjectTechItem {
  name: string;
  icon: string;
  color: string;
}

const FRONTEND_KEYS = ['angular', 'react', 'vue', 'svelte', 'nextjs', 'next.js', 'html', 'css', 'sass', 'scss', 'tailwind', 'bootstrap', 'javascript', 'typescript', 'rxjs', 'lucide'];
const BACKEND_KEYS = ['nestjs', 'nest.js', 'nest', 'nodejs', 'node.js', 'express', 'django', 'flask', 'spring', 'laravel', 'fastapi', 'python', 'php'];
const DATABASE_KEYS = ['mongodb', 'mongoose', 'mongo', 'postgres', 'postgresql', 'mysql', 'redis', 'sqlite', 'firebase', 'supabase', 'mariadb'];
const INFRA_KEYS = ['docker', 'kubernetes', 'aws', 'azure', 'gcp', 'nginx', 'linux', 'heroku', 'vercel', 'github actions'];
const TOOL_KEYS = ['git', 'github', 'gitlab', 'jira', 'figma', 'postman', 'jest', 'cypress', 'swagger', 'vscode', 'nodemailer', 'cloudinary'];

/** Average of visitor ratings, or the admin-set ranking while there are none. */
export function getProjectRating(project: any): number {
  return project?.ratingCount ? project.ratingAverage : project?.ranking || 0;
}

export function getStackIconUrl(stack: any): string {
  if (!stack || typeof stack === 'string') return '';
  return stack.iconLibrary?.url || stack.icon || '';
}

export function getProjectStackItems(project: any): ProjectTechItem[] {
  return (project?.stacks || [])
    .map((stack: any) => {
      if (!stack) return null;
      if (typeof stack === 'string') return { name: stack, icon: '', color: '' };
      if (!stack.name) return null;
      return {
        name: String(stack.name).trim(),
        icon: getStackIconUrl(stack),
        color: stack.color || ''
      };
    })
    .filter((item: ProjectTechItem | null): item is ProjectTechItem => !!item?.name);
}

export function getExtraLanguageItems(project: any): ProjectTechItem[] {
  const stackNames = new Set(getProjectStackItems(project).map(item => item.name.toLowerCase()));
  return (project?.languages || [])
    .map((name: string) => String(name || '').trim())
    .filter((name: string) => name && !stackNames.has(name.toLowerCase()))
    .map((name: string) => ({ name, icon: '', color: '' }));
}

export function getProjectTechItems(project: any): ProjectTechItem[] {
  const items = [...getProjectStackItems(project), ...getExtraLanguageItems(project)];
  const seen = new Set<string>();
  return items.filter(item => {
    const key = item.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getProjectTechNames(project: any): string[] {
  return getProjectTechItems(project).map(item => item.name);
}

export function getPrimaryTechs(project: any, limit = 4): string[] {
  return getProjectTechNames(project).slice(0, limit);
}

export function getPrimaryTechItems(project: any, limit = 4): ProjectTechItem[] {
  return getProjectStackItems(project).slice(0, limit);
}

export function inferProjectCategory(project: any): ProjectCategory {
  const haystack = `${project?.name || ''} ${project?.description || ''} ${getProjectTechNames(project).join(' ')}`.toLowerCase();
  if (haystack.includes('saas') || haystack.includes('dashboard') || haystack.includes('panel')) return 'SaaS';
  if (haystack.includes('herramienta') || haystack.includes('tool') || haystack.includes('cli')) return 'Herramienta';

  const hasFront = FRONTEND_KEYS.some(k => haystack.includes(k));
  const hasBack = BACKEND_KEYS.some(k => haystack.includes(k));
  if (hasFront && hasBack) return 'Full Stack';
  if (hasBack) return 'Backend';
  if (hasFront) return 'Frontend';
  return 'Proyecto';
}

export function inferProjectStatus(project: any): ProjectStatus {
  const haystack = `${project?.name || ''} ${project?.description || ''}`.toLowerCase();
  if (haystack.includes('experimental') || haystack.includes('playground') || haystack.includes('lab')) return 'Experimental';
  if (!project?.deployUrl || haystack.includes('desarrollo') || haystack.includes('wip')) return 'En desarrollo';
  return 'Finalizado';
}

export function getProjectDate(project: any): Date | null {
  if (project?.createdAt) return new Date(project.createdAt);
  if (project?.updatedAt) return new Date(project.updatedAt);
  const id = String(project?._id || '');
  if (/^[a-fA-F0-9]{24}$/.test(id)) {
    return new Date(parseInt(id.slice(0, 8), 16) * 1000);
  }
  return null;
}

export function formatProjectDate(project: any): string {
  const date = getProjectDate(project);
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-AR', { month: 'short', year: 'numeric' });
}

export function formatProjectDateFull(project: any): string {
  const date = getProjectDate(project);
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function groupProjectStack(project: any): { label: string; items: ProjectTechItem[] }[] {
  const techs = getProjectTechItems(project);
  const groups = [
    { label: 'Frontend', keys: FRONTEND_KEYS, items: [] as ProjectTechItem[] },
    { label: 'Backend', keys: BACKEND_KEYS, items: [] as ProjectTechItem[] },
    { label: 'Base de datos', keys: DATABASE_KEYS, items: [] as ProjectTechItem[] },
    { label: 'Infraestructura', keys: INFRA_KEYS, items: [] as ProjectTechItem[] },
    { label: 'Herramientas', keys: TOOL_KEYS, items: [] as ProjectTechItem[] }
  ];
  const matchOrder = [
    groups[2], // database before backend so Mongo/Mongoose stay in database
    groups[0],
    groups[1],
    groups[3],
    groups[4]
  ];
  const used = new Set<string>();

  for (const tech of techs) {
    const lower = tech.name.toLowerCase();
    const group = matchOrder.find(g => g.keys.some(k => lower.includes(k)));
    if (group) {
      group.items.push(tech);
      used.add(tech.name);
    }
  }

  const leftover = techs.filter(t => !used.has(t.name));
  if (leftover.length) {
    groups.push({ label: 'Otros', keys: [], items: leftover });
  }

  return groups.filter(g => g.items.length > 0);
}

export function statusClass(status: ProjectStatus): string {
  if (status === 'Finalizado') return 'status-done';
  if (status === 'En desarrollo') return 'status-dev';
  return 'status-exp';
}
