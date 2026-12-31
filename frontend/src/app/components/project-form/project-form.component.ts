import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';

type FormTab = 'general' | 'case-study' | 'tech-stack' | 'cicd' | 'deploy';
type DeployProjectType = 'backend' | 'frontend';

@Component({
  selector: 'app-project-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule],
  templateUrl: './project-form.component.html',
  styleUrls: ['./project-form.component.css']
})
export class ProjectFormComponent implements OnInit, OnDestroy {
  @Input() project: any = null;
  @Output() close = new EventEmitter<void>();
  @Output() save = new EventEmitter<void>();

  projectForm!: FormGroup;
  activeTab: FormTab = 'general';
  availableStacks: any[] = [];
  selectedStackIds: string[] = [];

  deployStatus: any = null;
  deployRunning = false;
  deployType: DeployProjectType | '' = '';
  private deployDrafts = {
    backend: { repo: '', web: '' },
    frontend: { repo: '', web: '' }
  };
  deployLogText = '';
  deployRunLabel = '';
  deployConfirm: { type: DeployProjectType; label: string; repo: string; web: string } | null = null;
  private deployPoll: ReturnType<typeof setInterval> | null = null;
  private activeDeployId = '';
  private statusRetry: ReturnType<typeof setTimeout> | null = null;

  constructor(private fb: FormBuilder, private dataService: DataService, private toast: ToastService) {}

  ngOnInit() {
    this.loadStacks();
    this.initForm();
    this.loadDeployStatus();
    this.loadLastDeploy();
  }

  ngOnDestroy() {
    this.stopDeployPoll();
    if (this.statusRetry) clearTimeout(this.statusRetry);
  }

  loadStacks() {
    this.dataService.getStacks().subscribe({
      next: (stacks) => {
        this.availableStacks = stacks;
      },
      error: (err) => {
        console.error('Error loading stacks', err);
      }
    });
  }

  loadDeployStatus(attempt = 0) {
    if (this.statusRetry) {
      clearTimeout(this.statusRetry);
      this.statusRetry = null;
    }
    this.dataService.getDeployStatus().subscribe({
      next: (status) => {
        this.deployStatus = status;
      },
      error: () => {
        if (attempt < 10) {
          this.deployStatus = { ...(this.deployStatus || {}), checking: true };
          this.statusRetry = setTimeout(() => this.loadDeployStatus(attempt + 1), 3000);
          return;
        }
        this.deployStatus = { enabled: false, running: false };
      }
    });
  }

  initForm() {
    this.selectedStackIds = this.project?.stacks?.map((s: any) => s._id) || [];
    this.deployType = '';
    this.deployDrafts = {
      backend: {
        repo: (this.project?.deployBackendRepoPath || (this.project?.deployType === 'backend' ? this.project?.deployRepoPath : '') || '').trim(),
        web: ''
      },
      frontend: {
        repo: (this.project?.deployFrontendRepoPath || (this.project?.deployType === 'frontend' ? this.project?.deployRepoPath : '') || '').trim(),
        web: (this.project?.deployWebPath || '').trim()
      }
    };
    
    this.projectForm = this.fb.group({
      name: [this.project?.name || '', Validators.required],
      description: [this.project?.description || '', Validators.required],
      imageUrl: [this.project?.imageUrl || ''],
      deployUrl: [this.project?.deployUrl || ''],
      ranking: [this.project?.ranking || 5, [Validators.required, Validators.min(1), Validators.max(5)]],
      githubUrl: [this.project?.githubUrl || ''],
      swaggerUrl: [this.project?.swaggerUrl || ''],
      active: [this.project?.active ?? true],
      challenge: [this.project?.challenge || ''],
      solution: [this.project?.solution || ''],
      impact: [this.project?.impact || ''],
      architectureUrl: [this.project?.architectureUrl || ''],
      languagesRaw: [this.project?.languages?.join(', ') || ''],
      envVariables: [this.project?.envVariables || ''],
      showTests: [this.project?.showTests ?? true],
      deployRepoPath: [''],
      deployWebPath: ['']
    });
    this.loadDeployDraft();
  }

  get deployRepoPathValue(): string {
    return (this.projectForm?.get('deployRepoPath')?.value || '').trim();
  }

  get deployWebPathValue(): string {
    return (this.projectForm?.get('deployWebPath')?.value || '').trim();
  }

  get canStartDeploy(): boolean {
    if (!this.deployStatus?.enabled || this.deployRunning || !this.project?._id) return false;
    if (this.pathsDirty) return false;
    const type = this.deployType;
    if (type !== 'backend' && type !== 'frontend') return false;
    const saved = this.savedDraft(type);
    if (!saved.repo) return false;
    if (type === 'frontend' && !saved.web) return false;
    return true;
  }

  get pathsDirty(): boolean {
    if (this.deployType !== 'backend' && this.deployType !== 'frontend') {
      return !!(this.deployRepoPathValue || this.deployWebPathValue);
    }
    const saved = this.savedDraft(this.deployType);
    const currentWeb = this.deployType === 'frontend' ? this.deployWebPathValue : '';
    return this.deployRepoPathValue !== saved.repo ||
      currentWeb !== saved.web;
  }

  private savedDraft(type: DeployProjectType): { repo: string; web: string } {
    if (type === 'frontend') {
      return {
        repo: (this.project?.deployFrontendRepoPath || (this.project?.deployType === 'frontend' ? this.project?.deployRepoPath : '') || '').trim(),
        web: (this.project?.deployWebPath || '').trim()
      };
    }
    return {
      repo: (this.project?.deployBackendRepoPath || (this.project?.deployType === 'backend' ? this.project?.deployRepoPath : '') || '').trim(),
      web: ''
    };
  }

  get deployCommandsPreview(): string {
    const repo = this.deployRepoPathValue;
    const web = this.deployWebPathValue;
    if (!this.deployType) return 'Elegí Backend o Frontend para ver los comandos.';
    if (!repo) return 'Completá la ruta del repo para ver los comandos.';
    if (this.deployType === 'frontend' && !web) return 'Completá la ruta web para ver los comandos.';

    if (this.deployType === 'backend') {
      const dirs = this.resolveBackendDirs(repo);
      return [
        `# cwd: ${dirs.gitRoot}`,
        `git -C ${dirs.gitRoot} pull`,
        `# cwd: ${dirs.appDir}`,
        'npm install --include=dev',
        'npm run build',
        'pm2 restart portafolio-backend --update-env'
      ].join('\n');
    }

    const dirs = this.resolveFrontendDirs(repo);
    return [
      `# cwd: ${dirs.gitRoot}`,
      `git -C ${dirs.gitRoot} pull`,
      `# cwd: ${dirs.appDir}`,
      'npm install --include=dev',
      'npx ng build --configuration production',
      `rsync -a --delete dist/frontend/browser/ ${web}/`
    ].join('\n');
  }

  setDeployType(type: string) {
    this.stashDeployDraft();
    this.deployType = type === 'frontend' || type === 'backend' ? type : '';
    this.loadDeployDraft();
  }

  private stashDeployDraft() {
    if (this.deployType !== 'backend' && this.deployType !== 'frontend') return;
    this.deployDrafts[this.deployType] = {
      repo: this.deployRepoPathValue,
      web: this.deployType === 'frontend' ? this.deployWebPathValue : this.deployDrafts.frontend.web
    };
  }

  private loadDeployDraft() {
    const draft = this.deployType === 'frontend' || this.deployType === 'backend'
      ? this.deployDrafts[this.deployType]
      : { repo: '', web: '' };
    this.projectForm?.patchValue({
      deployRepoPath: draft.repo,
      deployWebPath: this.deployType === 'frontend' ? draft.web : ''
    });
  }

  private resolveFrontendDirs(repoPath: string): { gitRoot: string; appDir: string } {
    const clean = repoPath.replace(/\/+$/, '');
    if (clean.endsWith('/frontend')) {
      return { gitRoot: clean.slice(0, -'/frontend'.length), appDir: clean };
    }
    return { gitRoot: clean, appDir: clean };
  }

  private resolveBackendDirs(repoPath: string): { gitRoot: string; appDir: string } {
    const clean = repoPath.replace(/\/+$/, '');
    if (clean.endsWith('/backend')) {
      return { gitRoot: clean.slice(0, -'/backend'.length), appDir: clean };
    }
    return { gitRoot: clean, appDir: `${clean}/backend` };
  }

  toggleStack(stackId: string) {
    const index = this.selectedStackIds.indexOf(stackId);
    if (index > -1) {
      this.selectedStackIds.splice(index, 1);
    } else {
      this.selectedStackIds.push(stackId);
    }
  }

  isStackSelected(stackId: string): boolean {
    return this.selectedStackIds.includes(stackId);
  }

  addStackById(stackId: string) {
    if (!stackId) return;
    if (!this.selectedStackIds.includes(stackId)) {
      this.selectedStackIds.push(stackId);
    }
  }

  getStackName(stackId: string): string {
    const stack = this.availableStacks.find(s => s._id === stackId);
    return stack ? stack.name : 'Cargando...';
  }

  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      this.dataService.uploadImage(file).subscribe({
        next: (res) => {
          this.projectForm.patchValue({ imageUrl: res.url });
          this.toast.success('Imagen subida correctamente');
        },
        error: () => {
          this.toast.error('Error al subir la imagen');
        }
      });
    }
  }

  onSubmit() {
    if (this.projectForm.invalid) {
      this.toast.warning('Completá el nombre, la descripción y un ranking entre 1 y 5');
      return;
    }

    const data = { ...this.projectForm.value };
    for (const field of ['githubUrl', 'swaggerUrl', 'deployUrl']) {
      data[field] = (data[field] || '').trim();
    }
    
    if (data.languagesRaw) {
      data.languages = data.languagesRaw.split(',').map((s: string) => s.trim()).filter((s: string) => s !== '');
    } else {
      data.languages = [];
    }
    delete data.languagesRaw;
    data.stacks = this.selectedStackIds;
    this.stashDeployDraft();
    const savedType = this.project?.deployType === 'frontend' || this.project?.deployType === 'backend'
      ? this.project.deployType
      : '';
    const deployType = this.deployType ||
      savedType ||
      (this.deployDrafts.backend.repo ? 'backend' : this.deployDrafts.frontend.repo ? 'frontend' : '');
    data.deployType = deployType;
    data.deployBackendRepoPath = this.deployDrafts.backend.repo;
    data.deployFrontendRepoPath = this.deployDrafts.frontend.repo;
    data.deployRepoPath = deployType === 'frontend'
      ? this.deployDrafts.frontend.repo
      : this.deployDrafts.backend.repo;
    data.deployWebPath = this.deployDrafts.frontend.web;

    const request = this.project 
      ? this.dataService.updateProject(this.project._id, data)
      : this.dataService.createProject(data);

    request.subscribe({
      next: () => {
        this.toast.success(this.project ? 'Proyecto actualizado' : 'Proyecto creado');
        this.save.emit();
      },
      error: (err) => {
        const msg = err.error?.message || 'Error al guardar el proyecto';
        this.toast.error(msg);
      }
    });
  }

  setTab(tab: FormTab) {
    this.activeTab = tab;
    if (tab === 'deploy') {
      this.loadDeployStatus();
      this.loadLastDeploy();
    }
  }

  startDeploy() {
    if (this.deployRunning) return;
    if (!this.project?._id) {
      this.toast.warning('Guardá el proyecto antes de actualizarlo');
      return;
    }
    if (this.pathsDirty) {
      this.toast.warning('Guardá las rutas antes de actualizar');
      return;
    }
    if (!this.canStartDeploy) {
      this.toast.warning('Completá y guardá el tipo y las rutas del proyecto');
      return;
    }

    const type = this.deployType === 'frontend' ? 'frontend' : 'backend';
    const saved = this.savedDraft(type);
    this.deployConfirm = {
      type,
      label: type === 'frontend' ? 'Frontend' : 'Backend',
      repo: saved.repo,
      web: saved.web
    };
  }

  cancelDeployConfirm() {
    this.deployConfirm = null;
  }

  confirmDeploy() {
    if (!this.deployConfirm || !this.project?._id || this.deployRunning) return;
    const type = this.deployConfirm.type;
    this.deployConfirm = null;

    this.deployRunning = true;
    this.deployRunLabel = 'En curso';
    this.deployLogText = 'Iniciando deploy...';

    this.dataService.startDeploy(this.project._id, type).subscribe({
      next: (run) => {
        this.activeDeployId = run.id;
        this.applyDeployRun(run);
        this.startDeployPoll();
      },
      error: (err) => {
        this.deployRunning = false;
        const msg = err.error?.message || 'No se pudo iniciar el deploy';
        this.deployRunLabel = 'Error';
        this.deployLogText = Array.isArray(msg) ? msg.join('\n') : msg;
        this.toast.error(this.deployLogText);
      }
    });
  }

  private loadLastDeploy() {
    if (!this.project?._id) return;
    this.dataService.getDeployLogs(this.project._id).subscribe({
      next: (run) => {
        this.applyDeployRun(run);
        if (run.status === 'running') {
          this.deployRunning = true;
          this.activeDeployId = run.id;
          this.startDeployPoll();
        }
      },
      error: () => {
        // Todavía no hay deploys para este proyecto.
      }
    });
  }

  private startDeployPoll() {
    this.stopDeployPoll();
    this.deployPoll = setInterval(() => this.pollDeploy(), 1500);
  }

  private pollDeploy() {
    const id = this.activeDeployId || this.project?._id;
    if (!id) return;
    this.dataService.getDeployLogs(id).subscribe({
      next: (run) => {
        this.applyDeployRun(run);
        if (run.status !== 'running') {
          this.deployRunning = false;
          this.stopDeployPoll();
          this.loadDeployStatus();
          if (run.status === 'success') this.toast.success('Deploy finalizado');
          else this.toast.error('Deploy con errores');
        }
      },
      error: () => {
        if (this.deployRunning) {
          this.deployRunLabel = 'En curso. Si el backend se reinicia, el log vuelve en unos segundos.';
        }
      }
    });
  }

  private applyDeployRun(run: any) {
    this.deployLogText = run?.log || '';
    if (run?.status === 'running') this.deployRunLabel = 'En curso';
    else if (run?.status === 'success') this.deployRunLabel = '';
    else if (run?.status === 'failed') this.deployRunLabel = 'Error';
  }

  private stopDeployPoll() {
    if (this.deployPoll) {
      clearInterval(this.deployPoll);
      this.deployPoll = null;
    }
  }

  onClose() {
    this.stopDeployPoll();
    this.close.emit();
  }
}
