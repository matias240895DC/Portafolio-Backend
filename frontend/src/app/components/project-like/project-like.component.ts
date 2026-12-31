import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-project-like',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './project-like.component.html',
  styleUrls: ['./project-like.component.css']
})
export class ProjectLikeComponent {
  @Input({ required: true }) project: any;
  @Input() compact = false;

  sending = false;
  justLiked = false;

  constructor(private dataService: DataService, private toast: ToastService) {}

  private get storageKey() { return `liked-project-${this.project._id}`; }

  get liked(): boolean { return !!localStorage.getItem(this.storageKey); }
  get count(): number { return this.project.likes || 0; }
  get countLabel(): string { return `${this.count} ${this.count === 1 ? 'like' : 'likes'}`; }
  get label(): string { return this.liked ? 'Te gusta' : 'Dar like'; }
  get hint(): string {
    return this.liked ? 'Ya le diste like a este proyecto' : '¿Te gusta este proyecto? Dale like';
  }
  get ariaLabel(): string {
    const action = this.liked ? `Ya le diste like a ${this.project.name}` : `Dar like a ${this.project.name}`;
    return `${action}. ${this.countLabel}`;
  }

  like(event: Event) {
    event.stopPropagation();
    if (this.sending) return;
    if (this.liked) {
      this.toast.info('Ya registraste un like en este proyecto.');
      return;
    }

    const project = this.project;
    const key = this.storageKey;
    this.sending = true;
    this.dataService.likeProject(project._id).subscribe({
      next: (res) => {
        this.sending = false;
        if (!res) {
          this.toast.error('No se pudo registrar el like');
          return;
        }
        project.likes = res.likes;
        localStorage.setItem(key, '1');
        this.justLiked = true;
        this.toast.success('¡Gracias por tu like!');
      },
      error: () => {
        this.sending = false;
        this.toast.error('No se pudo registrar el like');
      }
    });
  }
}
