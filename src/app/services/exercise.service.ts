import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { BulkDeleteResponse } from '../models/page.model';
import { Exercise, ExerciseInput, ExerciseListParams, ExercisesPage } from '../models';
import { buildListParams } from '../utils/list-params';

export interface ExerciseResponse {
  exercise: Exercise;
}

@Injectable({ providedIn: 'root' })
export class ExerciseService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/exercises`;

  /** GET /exercises */
  getExercises(params: ExerciseListParams = {}): Observable<ExercisesPage> {
    return this.http.get<ExercisesPage>(this.baseUrl, { params: buildListParams(params) });
  }

  /** GET /exercises/:id */
  getExercise(id: string): Observable<ExerciseResponse> {
    return this.http.get<ExerciseResponse>(`${this.baseUrl}/${id}`);
  }

  /** POST /exercises */
  createExercise(payload: ExerciseInput): Observable<ExerciseResponse> {
    return this.http.post<ExerciseResponse>(this.baseUrl, payload);
  }

  /** PUT /exercises/:id. La API reemplaza el ejercicio: hay que enviarlo entero */
  updateExercise(id: string, payload: ExerciseInput): Observable<ExerciseResponse> {
    return this.http.put<ExerciseResponse>(`${this.baseUrl}/${id}`, payload);
  }

  /** POST /exercises/:id/media. Sube la foto o el GIF de un ejercicio que aún no la tiene (solo ADMIN) */
  uploadMedia(id: string, file: File): Observable<ExerciseResponse> {
    return this.http.post<ExerciseResponse>(`${this.baseUrl}/${id}/media`, this.mediaBody(file));
  }

  /** PUT /exercises/:id/media. Cambia la imagen: la anterior deja de estar referenciada (solo ADMIN) */
  replaceMedia(id: string, file: File): Observable<ExerciseResponse> {
    return this.http.put<ExerciseResponse>(`${this.baseUrl}/${id}/media`, this.mediaBody(file));
  }

  /** DELETE /exercises/:id/media. Quita la imagen; el ejercicio se queda (solo ADMIN) */
  deleteMedia(id: string): Observable<ExerciseResponse> {
    return this.http.delete<ExerciseResponse>(`${this.baseUrl}/${id}/media`);
  }

  private mediaBody(file: File): FormData {
    const body = new FormData();
    body.append('file', file);
    return body;
  }

  /** DELETE /exercises/:id. Borrado lógico: la API solo marca isDeleted */
  softDeleteExercise(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /** PATCH /exercises/:id/restore. Recupera uno borrado lógicamente: isDeleted vuelve a false (solo ADMIN) */
  restoreExercise(id: string): Observable<ExerciseResponse> {
    return this.http.patch<ExerciseResponse>(`${this.baseUrl}/${id}/restore`, {});
  }

  /** DELETE /exercises/:id/hard. Borrado definitivo de la base de datos (solo ADMIN) */
  hardDeleteExercise(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/hard`);
  }

  /** DELETE /exercises con { ids }. Borrado lógico de varios a la vez (solo ADMIN) */
  softDeleteManyExercises(ids: string[]): Observable<BulkDeleteResponse> {
    return this.http.delete<BulkDeleteResponse>(this.baseUrl, { body: { ids } });
  }

  /** DELETE /exercises/hard con { ids }. Borrado definitivo de varios a la vez (solo ADMIN) */
  hardDeleteManyExercises(ids: string[]): Observable<BulkDeleteResponse> {
    return this.http.delete<BulkDeleteResponse>(`${this.baseUrl}/hard`, { body: { ids } });
  }
}
