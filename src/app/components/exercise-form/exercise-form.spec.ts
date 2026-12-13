import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { ExerciseForm } from './exercise-form';

const base = `${environment.apiUrl}/exercises`;

// Un ejercicio del catálogo tiene solo nombre y categoría
const plancha = { _id: 'e1', name: 'Plancha', category: 'CORE' as const };

describe('ExerciseForm', () => {
  let component: ExerciseForm;
  let fixture: ComponentFixture<ExerciseForm>;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const html = () => fixture.nativeElement as HTMLElement;

  const gif = () => new File(['gif'], 'bulgara.gif', { type: 'image/gif' });

  /** Simula que el equipo elige un archivo en el selector */
  const pick = (target: ComponentFixture<ExerciseForm>, file: File) => {
    const input = (target.nativeElement as HTMLElement).querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    target.detectChanges();
  };

  beforeEach(async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ExerciseForm],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ExerciseForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => httpMock.verify());

  /** Crea el formulario como edición: el id tiene que estar antes del primer detectChanges */
  const editFixture = async () => {
    const edit = TestBed.createComponent(ExerciseForm);
    edit.componentRef.setInput('id', 'e1');
    edit.detectChanges();
    httpMock.expectOne(`${base}/e1`).flush({ exercise: plancha });
    await edit.whenStable();
    edit.detectChanges();
    return edit;
  };

  it('has the names and the category as form controls, and nothing about sets or reps', () => {
    expect(Object.keys(component.form.controls)).toEqual(['name', 'nameEn', 'nameCa', 'category']);
  });

  it('renders the three name fields and the category, and nothing about sets or reps', () => {
    expect(html().querySelectorAll('input[type="text"]').length).toBe(3);
    expect(html().querySelectorAll('select').length).toBe(1);
    expect(html().querySelectorAll('input[type="number"]').length).toBe(0);

    const text = html().textContent ?? '';
    expect(text).toContain('Nombre *');
    expect(text).toContain('Nombre en inglés');
    expect(text).toContain('Nombre en catalán');
    expect(text).toContain('Categoría');
    expect(text).not.toContain('Series');
    expect(text).not.toContain('Repeticiones');
  });

  describe('names in English and Catalan', () => {
    const traducido = { ...plancha, nameEn: 'Plank', nameCa: 'Planxa' };

    const editTraducido = async () => {
      const edit = TestBed.createComponent(ExerciseForm);
      edit.componentRef.setInput('id', 'e1');
      edit.detectChanges();
      httpMock.expectOne(`${base}/e1`).flush({ exercise: traducido });
      await edit.whenStable();
      edit.detectChanges();
      return edit;
    };

    it('fills both names from the exercise when editing', async () => {
      const edit = await editTraducido();
      expect(edit.componentInstance.form.getRawValue()).toEqual({
        name: 'Plancha',
        nameEn: 'Plank',
        nameCa: 'Planxa',
        category: 'CORE',
      });
    });

    it('leaves both names empty for an exercise that has none (null from the API)', async () => {
      const edit = TestBed.createComponent(ExerciseForm);
      edit.componentRef.setInput('id', 'e1');
      edit.detectChanges();
      httpMock
        .expectOne(`${base}/e1`)
        .flush({ exercise: { ...plancha, nameEn: null, nameCa: null } });
      await edit.whenStable();

      expect(edit.componentInstance.form.getRawValue().nameEn).toBe('');
      expect(edit.componentInstance.form.getRawValue().nameCa).toBe('');
    });

    it('sends the edited Catalan name and keeps the English one', async () => {
      const edit = await editTraducido();
      edit.componentInstance.form.patchValue({ nameCa: 'Planxa lateral' });

      edit.componentInstance.save();
      edit.componentInstance.confirmSave();
      const request = httpMock.expectOne(`${base}/e1`);
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({
        name: 'Plancha',
        nameEn: 'Plank',
        nameCa: 'Planxa lateral',
        category: 'CORE',
      });
      request.flush({ exercise: traducido });
      await edit.whenStable();
    });

    it('does not send a name that is empty or only spaces, because the API rejects it', () => {
      component.form.patchValue({
        name: 'Press banca',
        category: 'CHEST',
        nameEn: '',
        nameCa: '   ',
      });
      component.save();
      component.confirmSave();

      const request = httpMock.expectOne(base);
      expect(request.request.body).toEqual({ name: 'Press banca', category: 'CHEST' });
      expect('nameEn' in request.request.body).toBe(false);
      expect('nameCa' in request.request.body).toBe(false);
      request.flush({ exercise: { _id: 'e2', name: 'Press banca', category: 'CHEST' } });
    });

    it('sends the English name trimmed when creating', () => {
      component.form.patchValue({ name: 'Press banca', nameEn: '  Bench press ' });
      component.save();
      component.confirmSave();

      const request = httpMock.expectOne(base);
      expect(request.request.body).toEqual({
        name: 'Press banca',
        nameEn: 'Bench press',
        category: 'CHEST',
      });
      request.flush({ exercise: { _id: 'e2', name: 'Press banca', category: 'CHEST' } });
    });
  });

  it('sends exactly the name and the category when creating, and only after confirming', () => {
    component.form.patchValue({ name: 'Press banca', category: 'CHEST' });
    component.save();
    expect(component.confirmOpen()).toBe(true);
    httpMock.expectNone(base);

    component.confirmSave();
    const request = httpMock.expectOne(base);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ name: 'Press banca', category: 'CHEST' });
    request.flush({ exercise: { _id: 'e2', name: 'Press banca', category: 'CHEST' } });

    expect(navigate).toHaveBeenCalledWith(['/exercises'], { replaceUrl: true });
  });

  it('fills both fields from the exercise returned by the API when editing', async () => {
    const edit = await editFixture();
    const element = edit.nativeElement as HTMLElement;

    expect((element.querySelector('input[type="text"]') as HTMLInputElement).value).toBe('Plancha');
    expect((element.querySelector('select') as HTMLSelectElement).value).toBe('CORE');
  });

  it('sends exactly the name and the category when editing', async () => {
    const edit = await editFixture();
    const text = (edit.nativeElement as HTMLElement).querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    text.value = 'Plancha lateral';
    text.dispatchEvent(new Event('input'));
    edit.detectChanges();

    edit.componentInstance.save();
    edit.componentInstance.confirmSave();
    const request = httpMock.expectOne(`${base}/e1`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ name: 'Plancha lateral', category: 'CORE' });
    request.flush({ exercise: { ...plancha, name: 'Plancha lateral' } });
    await edit.whenStable();
  });

  it('sends nothing when the name is missing or blank', () => {
    for (const name of ['', '   ']) {
      component.form.patchValue({ name });
      component.save();
      fixture.detectChanges();

      expect(component.confirmOpen()).toBe(false);
      expect(html().querySelector('.field-error')?.textContent?.trim()).toBe(
        'El nombre es obligatorio',
      );
      httpMock.expectNone(base);
    }
  });

  describe('media', () => {
    const withMedia = {
      ...plancha,
      mediaUrl: 'http://files/plancha.gif',
      mediaType: 'GIF' as const,
    };

    const editWithMedia = async () => {
      const edit = TestBed.createComponent(ExerciseForm);
      edit.componentRef.setInput('id', 'e1');
      edit.detectChanges();
      httpMock.expectOne(`${base}/e1`).flush({ exercise: withMedia });
      await edit.whenStable();
      edit.detectChanges();
      return edit;
    };

    it('creates the exercise first and uploads the chosen file afterwards', () => {
      component.form.patchValue({ name: 'Sentadilla búlgara', category: 'LEGS' });
      const file = gif();
      pick(fixture, file);
      expect(html().querySelector('img.media-preview')).not.toBeNull();

      component.save();
      component.confirmSave();
      const create = httpMock.expectOne(base);
      expect(create.request.method).toBe('POST');
      expect(create.request.body).toEqual({ name: 'Sentadilla búlgara', category: 'LEGS' });
      create.flush({ exercise: { _id: 'e9', name: 'Sentadilla búlgara', category: 'LEGS' } });
      expect(navigate).not.toHaveBeenCalled();

      const upload = httpMock.expectOne(`${base}/e9/media`);
      expect(upload.request.method).toBe('POST');
      expect((upload.request.body as FormData).get('file')).toBe(file);
      upload.flush({ exercise: { _id: 'e9' } });
      expect(navigate).toHaveBeenCalledWith(['/exercises'], { replaceUrl: true });
    });

    it('shows the uploading state and blocks a second submit while it runs', () => {
      component.form.patchValue({ name: 'Sentadilla búlgara' });
      pick(fixture, gif());
      component.save();
      component.confirmSave();
      httpMock.expectOne(base).flush({ exercise: { _id: 'e9', name: 'S', category: 'CHEST' } });
      fixture.detectChanges();

      const button = html().querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.textContent).toContain('Subiendo imagen');
      httpMock.expectOne(`${base}/e9/media`).flush({ exercise: { _id: 'e9' } });
    });

    it('rejects a video or a file over 5 MB with a clear message and uploads nothing', () => {
      const video = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
      pick(fixture, video);
      expect(html().querySelector('.alert')?.textContent).toContain('JPEG, PNG, GIF o WebP');
      expect(html().querySelector('img.media-preview')).toBeNull();

      const big = new File([new ArrayBuffer(6 * 1024 * 1024)], 'big.gif', { type: 'image/gif' });
      pick(fixture, big);
      expect(html().querySelector('.alert')?.textContent).toContain('5 MB');
      expect(html().querySelector('img.media-preview')).toBeNull();

      component.form.patchValue({ name: 'Sentadilla' });
      component.save();
      component.confirmSave();
      httpMock
        .expectOne(base)
        .flush({ exercise: { _id: 'e9', name: 'Sentadilla', category: 'CHEST' } });
      httpMock.expectNone(`${base}/e9/media`);
    });

    it('keeps the chosen file when the name is missing, and saves both once it is filled', () => {
      const file = gif();
      pick(fixture, file);
      component.save();
      expect(component.confirmOpen()).toBe(false);
      httpMock.expectNone(base);
      expect(html().querySelector('img.media-preview')).not.toBeNull();

      component.form.patchValue({ name: 'Sentadilla búlgara' });
      component.save();
      component.confirmSave();
      httpMock.expectOne(base).flush({ exercise: { _id: 'e9', name: 'S', category: 'CHEST' } });
      expect((httpMock.expectOne(`${base}/e9/media`).request.body as FormData).get('file')).toBe(
        file,
      );
    });

    it('replaces the image of an exercise that already had one', async () => {
      const edit = await editWithMedia();
      const img = (edit.nativeElement as HTMLElement).querySelector(
        'img.media-preview',
      ) as HTMLImageElement;
      expect(img.src).toContain('plancha.gif');

      const file = new File(['p'], 'nueva.png', { type: 'image/png' });
      pick(edit, file);
      edit.componentInstance.save();
      edit.componentInstance.confirmSave();
      httpMock.expectOne(`${base}/e1`).flush({ exercise: withMedia });
      const replace = httpMock.expectOne(`${base}/e1/media`);
      expect(replace.request.method).toBe('PUT');
      expect((replace.request.body as FormData).get('file')).toBe(file);
      replace.flush({ exercise: withMedia });
      await edit.whenStable();
    });

    it('removes the image of an exercise when asked and saved', async () => {
      const edit = await editWithMedia();
      const remove = (edit.nativeElement as HTMLElement).querySelector(
        'button.remove-media',
      ) as HTMLButtonElement;
      remove.click();
      edit.detectChanges();
      expect((edit.nativeElement as HTMLElement).querySelector('img.media-preview')).toBeNull();
      httpMock.expectNone(`${base}/e1/media`);

      edit.componentInstance.save();
      edit.componentInstance.confirmSave();
      httpMock.expectOne(`${base}/e1`).flush({ exercise: withMedia });
      const del = httpMock.expectOne(`${base}/e1/media`);
      expect(del.request.method).toBe('DELETE');
      del.flush({ exercise: plancha });
      await edit.whenStable();
    });

    it('does not touch the media when none was chosen or removed', async () => {
      const edit = await editWithMedia();
      edit.componentInstance.save();
      edit.componentInstance.confirmSave();
      httpMock.expectOne(`${base}/e1`).flush({ exercise: withMedia });
      httpMock.expectNone(`${base}/e1/media`);
      await edit.whenStable();
    });

    it('does not create the exercise twice when the upload fails and the user retries', () => {
      component.form.patchValue({ name: 'Sentadilla búlgara' });
      pick(fixture, gif());
      component.save();
      component.confirmSave();
      httpMock.expectOne(base).flush({ exercise: { _id: 'e9', name: 'S', category: 'CHEST' } });
      httpMock
        .expectOne(`${base}/e9/media`)
        .flush({ message: 'Archivo demasiado grande' }, { status: 413, statusText: 'x' });
      expect(component.saving()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();

      component.save();
      component.confirmSave();
      const retry = httpMock.expectOne(`${base}/e9`);
      expect(retry.request.method).toBe('PUT');
      retry.flush({ exercise: { _id: 'e9', name: 'S', category: 'CHEST' } });
      httpMock.expectOne(`${base}/e9/media`).flush({ exercise: { _id: 'e9' } });
    });
  });
});
