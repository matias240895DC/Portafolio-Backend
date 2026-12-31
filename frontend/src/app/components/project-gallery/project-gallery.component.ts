import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DataService } from '../../services/data.service';
import { ProjectListComponent } from '../project-list/project-list.component';
import {
  getProjectDate,
  getProjectRating,
  getProjectTechNames,
  inferProjectCategory,
  inferProjectStatus,
  SortMode
} from '../../utils/project-presentation';

@Component({
  selector: 'app-project-gallery',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, ProjectListComponent],
  templateUrl: './project-gallery.component.html',
  styleUrls: ['./project-gallery.component.css']
})
export class ProjectGalleryComponent implements OnInit {
  projects: any[] = [];
  loading = true;
  searchTerm = '';
  categoryFilter = 'all';
  techFilter = 'all';
  statusFilter = 'all';
  sortMode: SortMode = 'recent';

  constructor(private dataService: DataService) {}

  ngOnInit() {
    this.dataService.getProjects().subscribe({
      next: (p) => {
        this.projects = p.filter(proj => proj.active);
        this.loading = false;
      },
      error: () => this.loading = false
    });
  }

  get categories(): string[] {
    return Array.from(new Set(this.projects.map(p => inferProjectCategory(p)))).sort();
  }

  get technologies(): string[] {
    return Array.from(new Set(this.projects.flatMap(p => getProjectTechNames(p)))).sort();
  }

  get statuses(): string[] {
    return Array.from(new Set(this.projects.map(p => inferProjectStatus(p)))).sort();
  }

  get filteredProjects() {
    const term = this.searchTerm.trim().toLowerCase();
    const filtered = this.projects.filter(project => {
      const matchesSearch = !term || `${project.name} ${project.description}`.toLowerCase().includes(term);
      const matchesCategory = this.categoryFilter === 'all' || inferProjectCategory(project) === this.categoryFilter;
      const matchesTech = this.techFilter === 'all' || getProjectTechNames(project).includes(this.techFilter);
      const matchesStatus = this.statusFilter === 'all' || inferProjectStatus(project) === this.statusFilter;
      return matchesSearch && matchesCategory && matchesTech && matchesStatus;
    });

    return filtered.sort((a, b) => {
      if (this.sortMode === 'popular') return (b.likes || 0) - (a.likes || 0);
      if (this.sortMode === 'ranking') return getProjectRating(b) - getProjectRating(a);
      const dateA = getProjectDate(a)?.getTime() || 0;
      const dateB = getProjectDate(b)?.getTime() || 0;
      return dateB - dateA;
    });
  }
}
