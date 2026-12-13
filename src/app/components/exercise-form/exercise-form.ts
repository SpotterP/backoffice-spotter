import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import {
  EXERCISE_CATEGORIES,
  EXERCISE_CATEGORY_LABELS,
  Exercise,
  ExerciseCategory,
  ExerciseInput,
} from '../../models';
import { ExerciseService } from '../../services/exercise.service';
import { apiErrorMessage } from '../../utils/api-error';
import { ConfirmModal } from '../confirm-modal/confirm-modal';

// Lo que valida el backend; aquí solo se avisa antes de intentar subir
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MEDIA_MAX_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-exercise-form',
  imports: [ReactiveFormsModule, RouterLink, ConfirmModal],
  templateUrl: './exercise-form.html',
  styles: `
    :host {
      display: block;
      max-width: 560px;
    }
    .media-preview {
      display: block;
      max-width: 100%;
      max-height: 240px;
      margin: 0.5rem 0;
    }
  `,
})
export class ExerciseForm implements OnInit, OnDestroy {
  private fb = inject(NonNullableFormBuilder);
  private exerciseService = inject(ExerciseService);
  private router = inject(Router);

  // Viene del :id de la ruta. En exercises/new no hay id y el formulario sirve para crear
  id = input<string>();

  readonly categories = EXERCISE_CATEGORIES;
  readonly categoryLabels = EXERCISE_CATEGORY_LABELS;

  loading = signal(false);
  loadFailed = signal(false);
  saving = signal(false);
  // Aviso de confirmación que se enseña antes de enviar el formulario
  confirmOpen = signal(false);
  error = signal('');

  // Imagen: la ya guardada, la recién elegida y si se pidió quitarla
  currentMediaUrl = signal<string | null>(null);
  chosenFile = signal<File | null>(null);
  chosenPreviewUrl = signal<string | null>(null);
  removeCurrentMedia = signal(false);
  // true mientras se sube la imagen, ya con el ejercicio guardado
  uploading = signal(false);
  // Tras crear el ejercicio, un reintento tiene que editarlo, no crearlo otra vez
  private createdId: string | null = null;

  form = this.fb.group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
    nameEn: [''],
    nameCa: [''],
    category: ['CHEST' as ExerciseCategory, Validators.required],
  });

  ngOnInit(): void {
    const id = this.id();
    if (!id) {
      return;
    }

    this.loading.set(true);
    this.exerciseService.getExercise(id).subscribe({
      next: (response) => {
        this.fillForm(response.exercise);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(apiErrorMessage(err));
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    // No se guarda hasta que el usuario confirma en el aviso
    this.confirmOpen.set(true);
  }

  cancelSave(): void {
    this.confirmOpen.set(false);
  }

  confirmSave(): void {
    this.confirmOpen.set(false);

    const id = this.id() ?? this.createdId ?? undefined;
    // La API reemplaza el ejercicio entero al editar, así que se envían todos los campos
    const exercise = this.toInput();
    const request = id
      ? this.exerciseService.updateExercise(id, exercise)
      : this.exerciseService.createExercise(exercise);

    this.saving.set(true);
    this.error.set('');
    request.subscribe({
      next: (response) => {
        this.createdId = response.exercise._id;
        this.saveMedia(response.exercise);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(apiErrorMessage(err));
        this.saving.set(false);
      },
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    if (!MEDIA_TYPES.includes(file.type)) {
      this.error.set('Formato no válido. Se aceptan imágenes JPEG, PNG, GIF o WebP.');
      return;
    }
    if (file.size > MEDIA_MAX_BYTES) {
      this.error.set('El archivo pesa demasiado. El máximo son 5 MB.');
      return;
    }

    this.error.set('');
    this.dropChosenFile();
    this.chosenFile.set(file);
    this.chosenPreviewUrl.set(URL.createObjectURL(file));
    this.removeCurrentMedia.set(false);
  }

  /** Quita la imagen elegida; si no había, marca la guardada para borrarla al guardar */
  removeMedia(): void {
    if (this.chosenFile()) {
      this.dropChosenFile();
    } else {
      this.removeCurrentMedia.set(true);
    }
  }

  get previewUrl(): string | null {
    return this.chosenPreviewUrl() ?? (this.removeCurrentMedia() ? null : this.currentMediaUrl());
  }

  ngOnDestroy(): void {
    this.dropChosenFile();
  }

  // La imagen va después de guardar el ejercicio, porque necesita su identificador
  private saveMedia(exercise: Exercise): void {
    const file = this.chosenFile();
    const hadMedia = !!(exercise.mediaUrl ?? this.currentMediaUrl());
    let request = null;
    if (file) {
      request = hadMedia
        ? this.exerciseService.replaceMedia(exercise._id, file)
        : this.exerciseService.uploadMedia(exercise._id, file);
    } else if (this.removeCurrentMedia() && hadMedia) {
      request = this.exerciseService.deleteMedia(exercise._id);
    }

    if (!request) {
      this.router.navigate(['/exercises'], { replaceUrl: true });
      return;
    }

    this.uploading.set(true);
    request.subscribe({
      next: () => this.router.navigate(['/exercises'], { replaceUrl: true }),
      error: (err: HttpErrorResponse) => {
        this.error.set(apiErrorMessage(err));
        this.uploading.set(false);
        this.saving.set(false);
      },
    });
  }

  // nameEn y nameCa son opcionales y el backend rechaza el texto vacío: solo se mandan si tienen algo
  private toInput(): ExerciseInput {
    const { name, nameEn, nameCa, category } = this.form.getRawValue();
    const input: ExerciseInput = { name, category };
    if (nameEn.trim()) {
      input.nameEn = nameEn.trim();
    }
    if (nameCa.trim()) {
      input.nameCa = nameCa.trim();
    }
    return input;
  }

  private dropChosenFile(): void {
    const url = this.chosenPreviewUrl();
    if (url) {
      URL.revokeObjectURL(url);
    }
    this.chosenFile.set(null);
    this.chosenPreviewUrl.set(null);
  }

  private fillForm(exercise: Exercise): void {
    this.form.patchValue({
      name: exercise.name,
      nameEn: exercise.nameEn ?? '',
      nameCa: exercise.nameCa ?? '',
      category: exercise.category,
    });
    this.currentMediaUrl.set(exercise.mediaUrl ?? null);
  }
}
