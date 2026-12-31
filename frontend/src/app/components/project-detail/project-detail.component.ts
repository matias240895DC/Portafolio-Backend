import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';
import { ConfigService, SiteConfig } from '../../services/config.service';
import { TestRunnerModalComponent } from '../test-runner-modal/test-runner-modal.component';
import { ProjectLikeComponent } from '../project-like/project-like.component';
import { Subscription } from 'rxjs';
import {
  formatProjectDateFull,
  getExtraLanguageItems,
  getProjectRating,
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
  imports: [CommonModule, FormsModule, RouterModule, TestRunnerModalComponent, ProjectLikeComponent],
  templateUrl: './project-detail.component.html',
  styleUrls: ['./project-detail.component.css']
})
export class ProjectDetailComponent implements OnInit, OnDestroy {
  project: any = null;
  comments: any[] = [];
  loading = true;
  notFound = false;
  activeTab: 'summary' | 'analysis' | 'stack' | 'links' | 'feedback' = 'summary';
  newComment = { name: '', content: '', rating: 0 };
  readonly stars = [1, 2, 3, 4, 5];
  hoverRating = 0;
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
  get hasLinks() {
    const p = this.project;
    return !!(p && (p.deployUrl || p.githubUrl || p.swaggerUrl || p.docUrl));
  }
  get rating() { return getProjectRating(this.project); }
  get roundedRating() { return Math.round(this.rating); }
  get publishedAt() { return this.project ? formatProjectDateFull(this.project) : ''; }

  setTab(tab: 'summary' | 'analysis' | 'stack' | 'links' | 'feedback') {
    this.activeTab = tab;
  }

  loadComments() {
    if (!this.project) return;
    this.commentsLoading = true;
    this.dataService.getProjectComments(this.project._id).subscribe({
      next: (comments) => {
        this.comments = comments;
        this.refreshRating();
        this.commentsLoading = false;
      },
      error: () => this.commentsLoading = false
    });
  }

  /** Same calculation as the API, so the average updates right after posting. */
  private refreshRating() {
    const ratings = this.comments.map(c => c.rating).filter(r => r >= 1 && r <= 5);
    const total = ratings.reduce((sum, r) => sum + r, 0);
    this.project.ratingCount = ratings.length;
    this.project.ratingAverage = ratings.length ? Math.round((total / ratings.length) * 10) / 10 : null;
  }

  setRating(rating: number) {
    this.newComment.rating = rating;
  }

  addComment() {
    if (this.submittingComment || !this.project) return;
    const name = this.newComment.name.trim();
    const content = this.newComment.content.trim();
    const rating = this.newComment.rating;
    if (name.length < 2 || content.length < 8) {
      this.toast.warning('Completá nombre y un comentario de al menos 8 caracteres.');
      return;
    }
    if (!rating) {
      this.toast.warning('Elegí de 1 a 5 estrellas para valorar el proyecto.');
      return;
    }

    this.submittingComment = true;
    this.dataService.addProjectComment(this.project._id, { name, content, rating }).subscribe({
      next: () => {
        this.newComment = { name: '', content: '', rating: 0 };
        this.hoverRating = 0;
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
