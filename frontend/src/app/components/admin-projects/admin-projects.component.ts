import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';
import { ProjectFormComponent } from '../project-form/project-form.component';

@Component({
  selector: 'app-admin-projects',
  standalone: true,
  imports: [CommonModule, ProjectFormComponent],
  templateUrl: './admin-projects.component.html',
  styleUrls: ['./admin-projects.component.css']
})
export class AdminProjectsComponent implements OnInit {
  projects: any[] = [];
  showForm = false;
  selectedProject: any = null;
  currentPage = 1;
  pageSize = 5;

  get totalPages() {
    return Math.ceil(this.projects.length / this.pageSize);
  }

  get paginatedProjects() {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.projects.slice(start, start + this.pageSize);
  }

  nextPage() {
    if (this.currentPage < this.totalPages) this.currentPage++;
  }

  prevPage() {
    if (this.currentPage > 1) this.currentPage--;
  }

  constructor(
    private dataService: DataService,
    private toast: ToastService
  ) {}

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.dataService.getAdminProjects().subscribe({
      next: (p) => {
        this.projects = p;
        this.showForm = false;
        this.selectedProject = null;
      },
      error: () => this.toast.error('Error al cargar proyectos')
    });
  }

  openForm(project: any = null) {
    if (!project?._id) {
      this.selectedProject = null;
      this.showForm = true;
      return;
    }

    this.dataService.getAdminProject(project._id).subscribe({
      next: (full) => {
        this.selectedProject = full;
        this.showForm = true;
      },
      error: () => this.toast.error('No se pudo cargar el proyecto')
    });
  }

  closeForm() {
    this.showForm = false;
    this.selectedProject = null;
  }

  toggleActive(project: any) {
    this.dataService.updateProject(project._id, { active: !project.active }).subscribe({
      next: () => {
        this.toast.success(`Proyecto ${project.active ? 'desactivado' : 'activado'}`);
        this.refresh();
      },
      error: () => this.toast.error('Error al cambiar estado')
    });
  }

  deleteProject(id: string) {
    if (confirm('¿Estás seguro de eliminar este proyecto?')) {
      this.dataService.deleteProject(id).subscribe({
        next: () => {
          this.toast.success('Proyecto eliminado');
          this.refresh();
        },
        error: () => this.toast.error('Error al eliminar proyecto')
      });
    }
  }
}
