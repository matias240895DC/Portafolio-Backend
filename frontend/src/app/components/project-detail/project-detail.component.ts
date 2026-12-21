import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';
import { ConfigService, SiteConfig } from '../../services/config.service';
import { TestRunnerModalComponent } from '../test-runner-modal/test-runner-modal.component';
import { Subscription } from 'rxjs';
import {
  formatProjectDateFull,
  getExtraLanguageItems,
  getProjectStackItems,
  getProjectTechItems,
  groupProjectStack,
  inferProjectCategory,
  inferProjectStatus,
  statusClass
} from '../../utils/project-presentation';

@Component({
  selector: 'app-project-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TestRunnerModalComponent],
  templateUrl: './project-detail.component.html',
  styleUrls: ['./project-detail.component.css']
})
export class ProjectDetailComponent implements OnInit, OnDestroy {
  project: any = null;
  comments: any[] = [];
  loading = true;
  notFound = false;
  activeTab: 'summary' | 'analysis' | 'stack' | 'links' | 'feedback' = 'summary';
  newComment = { name: '', content: '' };
  submittingComment = false;
  commentsLoading = false;
  showTestRunner = false;
  showArchitecture = false;
  testTarget: 'backend' | 'frontend' = 'backend';
  config: SiteConfig | null = null;
  private sub: Subscription | null = null;

  constructor(
    private route: ActivatedRoute,
    private dataService: DataService,
    private toast: ToastService,
    private configService: ConfigService
  ) {}

  ngOnInit() {
    this.sub = this.configService.config$.subscribe(c => this.config = c);
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.notFound = true;
      this.loading = false;
      return;
    }

    this.dataService.getProject(id).subscribe({
      next: (project) => {
        if (!project || project.active === false) {
          this.notFound = true;
        } else {
          this.project = project;
          this.loadComments();
        }
        this.loading = false;
      },
      error: () => {
        this.notFound = true;
        this.loading = false;
      }
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  get category() { return this.project ? inferProjectCategory(this.project) : ''; }
  get status() { return this.project ? inferProjectStatus(this.project) : ''; }
  get statusTone() { return this.project ? statusClass(this.status as any) : ''; }
  get stackItems() { return this.project ? getProjectStackItems(this.project) : []; }
  get extraLanguages() { return this.project ? getExtraLanguageItems(this.project) : []; }
  get techs() { return this.project ? getProjectTechItems(this.project) : []; }
  get stackGroups() { return this.project ? groupProjectStack(this.project) : []; }
  get publishedAt() { return this.project ? formatProjectDateFull(this.project) : ''; }

  setTab(tab: 'summary' | 'analysis' | 'stack' | 'links' | 'feedback') {
    this.activeTab = tab;
  }

  likeProject() {
    if (!this.project) return;
    const key = `liked-project-${this.project._id}`;
    if (localStorage.getItem(key)) {
      this.toast.info('Ya registraste un like en este proyecto.');
      return;
    }
    this.dataService.likeProject(this.project._id).subscribe({
      next: (res) => {
        this.project.likes = res.likes;
        localStorage.setItem(key, '1');
      },
      error: () => this.toast.error('No se pudo registrar el like')
    });
  }

  isLiked(): boolean {
    return this.project ? !!localStorage.getItem(`liked-project-${this.project._id}`) : false;
  }

  loadComments() {
    if (!this.project) return;
    this.commentsLoading = true;
    this.dataService.getProjectComments(this.project._id).subscribe({
      next: (comments) => {
        this.comments = comments;
        this.commentsLoading = false;
      },
      error: () => this.commentsLoading = false
    });
  }

  addComment() {
    if (this.submittingComment || !this.project) return;
    const name = this.newComment.name.trim();
    const content = this.newComment.content.trim();
    if (name.length < 2 || content.length < 8) {
      this.toast.warning('Completá nombre y un comentario de al menos 8 caracteres.');
      return;
    }

    this.submittingComment = true;
    this.dataService.addProjectComment(this.project._id, { name, content }).subscribe({
      next: () => {
        this.newComment = { name: '', content: '' };
        this.submittingComment = false;
        this.toast.success('Comentario publicado');
        this.loadComments();
      },
      error: () => {
        this.submittingComment = false;
        this.toast.error('No se pudo publicar el comentario');
      }
    });
  }

  runTests(target: 'backend' | 'frontend') {
    this.testTarget = target;
    this.showTestRunner = true;
  }
}
