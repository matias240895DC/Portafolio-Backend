import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ProjectLikeComponent } from '../project-like/project-like.component';
import {
  formatProjectDate,
  getPrimaryTechItems,
  getProjectRating,
  inferProjectCategory,
  inferProjectStatus,
  statusClass
} from '../../utils/project-presentation';

@Component({
  selector: 'app-project-list',
  standalone: true,
  imports: [CommonModule, RouterModule, ProjectLikeComponent],
  templateUrl: './project-list.component.html',
  styleUrls: ['./project-list.component.css']
})
export class ProjectListComponent implements OnChanges {
  @Input() projects: any[] = [];
  @Input() pageSize = 6;
  @Input() showPagination = true;

  currentPage = 1;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projects']) {
      this.currentPage = 1;
    }
  }

  get totalPages() {
    return Math.max(1, Math.ceil(this.projects.length / this.pageSize));
  }

  get paginatedProjects() {
    if (!this.showPagination) return this.projects;
    const start = (this.currentPage - 1) * this.pageSize;
    return this.projects.slice(start, start + this.pageSize);
  }

  nextPage() {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  prevPage() {
    if (this.currentPage > 1) this.currentPage--;
  }

  categoryOf(project: any) {
    return inferProjectCategory(project);
  }

  statusOf(project: any) {
    return inferProjectStatus(project);
  }

  statusClassOf(project: any) {
    return statusClass(this.statusOf(project));
  }

  techsOf(project: any) {
    return getPrimaryTechItems(project, 4);
  }

  ratingOf(project: any) {
    return getProjectRating(project);
  }

  dateOf(project: any) {
    return formatProjectDate(project);
  }
}
