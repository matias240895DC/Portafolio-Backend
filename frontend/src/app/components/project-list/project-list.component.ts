import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DataService } from '../../services/data.service';
import {
  formatProjectDate,
  getPrimaryTechItems,
  inferProjectCategory,
  inferProjectStatus,
  statusClass
} from '../../utils/project-presentation';

@Component({
  selector: 'app-project-list',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './project-list.component.html',
  styleUrls: ['./project-list.component.css']
})
export class ProjectListComponent implements OnChanges {
  @Input() projects: any[] = [];
  @Input() pageSize = 6;
  @Input() showPagination = true;

  currentPage = 1;

  constructor(private dataService: DataService) {}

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

  dateOf(project: any) {
    return formatProjectDate(project);
  }

  likeProject(project: any, event: Event) {
    event.stopPropagation();
    const key = `liked-project-${project._id}`;
    if (localStorage.getItem(key)) return;
    this.dataService.likeProject(project._id).subscribe(res => {
      project.likes = res.likes;
      localStorage.setItem(key, '1');
    });
  }

  isLiked(project: any): boolean {
    return !!localStorage.getItem(`liked-project-${project._id}`);
  }
}
