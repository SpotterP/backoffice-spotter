import { Component, computed, effect, input, signal } from '@angular/core';

import { ExerciseMediaType } from '../../models';

// Miniatura de un ejercicio: la foto, o un hueco si no tiene. Un GIF se enseña quieto (su primer frame)
@Component({
  selector: 'app-exercise-thumb',
  template: `
    @if (shownUrl(); as src) {
      <img class="thumb" [src]="src" [alt]="name()" />
    } @else {
      <span class="thumb thumb-empty" aria-label="Sin imagen"></span>
    }
  `,
  styles: `
    :host {
      display: inline-block;
      vertical-align: middle;
    }
    .thumb {
      display: block;
      width: 40px;
      height: 40px;
      object-fit: cover;
      border-radius: 4px;
    }
    .thumb-empty {
      border: 1px dashed currentColor;
      opacity: 0.4;
    }
  `,
})
export class ExerciseThumb {
  url = input<string | null | undefined>();
  type = input<ExerciseMediaType | null | undefined>();
  name = input('');

  // Primer frame del GIF; null si no se ha podido leer y entonces se enseña el GIF tal cual
  private still = signal<string | null>(null);

  shownUrl = computed(() => {
    const url = this.url();
    if (!url) {
      return null;
    }
    return this.type() === 'GIF' ? (this.still() ?? url) : url;
  });

  constructor() {
    effect(() => {
      const url = this.url();
      this.still.set(null);
      if (url && this.type() === 'GIF') {
        this.readFirstFrame(url);
      }
    });
  }

  private readFirstFrame(url: string): void {
    const image = new Image();
    // Sin CORS en el servidor de ficheros el canvas no se puede leer: entonces queda el GIF animado
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) {
          return;
        }
        context.drawImage(image, 0, 0);
        this.still.set(canvas.toDataURL('image/png'));
      } catch {
        // canvas contaminado: se deja el GIF animado
      }
    };
    image.src = url;
  }
}
