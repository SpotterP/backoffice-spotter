import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { ExercisesList } from './exercises-list';

const emptyPage = (page: number, total: number, totalPages: number) => ({
  exercises: [],
  pagination: {
    page,
    limit: 10,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  },
});

describe('ExercisesList', () => {
  let component: ExercisesList;
  let fixture: ComponentFixture<ExercisesList>;
  let httpMock: HttpTestingController;
  const base = `${environment.apiUrl}/exercises`;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExercisesList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ExercisesList);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(`${base}?page=1&limit=10&sort=name&order=asc`).flush(emptyPage(1, 25, 3));
    await fixture.whenStable();
  });

  afterEach(() => httpMock.verify());

  it('shows the pagination metadata of the API', () => {
    expect(component.total()).toBe(25);
    expect(component.totalPages()).toBe(3);
  });

  it('requests the selected page', () => {
    component.loadPage(2);
    httpMock.expectOne(`${base}?page=2&limit=10&sort=name&order=asc`).flush(emptyPage(2, 25, 3));
    expect(component.page()).toBe(2);
  });

  it('filters by category from the first page', () => {
    component.category.set('LEGS');
    component.loadPage(1);
    httpMock
      .expectOne(`${base}?page=1&limit=10&category=LEGS&sort=name&order=asc`)
      .flush(emptyPage(1, 0, 0));
    expect(component.totalPages()).toBe(1);
  });

  it('soft delete and hard delete send different requests, then reload the list', () => {
    const exercise = { _id: 'e1', name: 'Plancha', category: 'CORE' as const };

    component.askDelete(exercise);
    component.softDelete();
    const soft = httpMock.expectOne(`${base}/e1`);
    expect(soft.request.method).toBe('DELETE');
    soft.flush(null);
    httpMock.expectOne(`${base}?page=1&limit=10&sort=name&order=asc`).flush(emptyPage(1, 0, 0));

    component.askDelete(exercise);
    component.hardDelete();
    const hard = httpMock.expectOne(`${base}/e1/hard`);
    expect(hard.request.method).toBe('DELETE');
    hard.flush(null);
    httpMock.expectOne(`${base}?page=1&limit=10&sort=name&order=asc`).flush(emptyPage(1, 0, 0));

    expect(component.exerciseToDelete()).toBeNull();
  });

  it('deletes the selected rows in one request, soft and hard', () => {
    const rows = [
      { _id: 'e1', name: 'Plancha', category: 'CORE' as const },
      { _id: 'e2', name: 'Press', category: 'CHEST' as const },
    ];
    component.exercises.set(rows);

    component.toggleAll();
    expect(component.allSelected()).toBe(true);
    expect(component.selectedCount()).toBe(2);

    component.askBulkDelete();
    expect(component.bulkOpen()).toBe(true);
    component.softDelete();
    const soft = httpMock.expectOne(base);
    expect(soft.request.method).toBe('DELETE');
    expect(soft.request.body).toEqual({ ids: ['e1', 'e2'] });
    soft.flush({ deleted: 2 });
    httpMock.expectOne(`${base}?page=1&limit=10&sort=name&order=asc`).flush(emptyPage(1, 0, 0));
    expect(component.selectedCount()).toBe(0);
    expect(component.bulkOpen()).toBe(false);

    component.toggleSelect('e1');
    component.askBulkDelete();
    component.hardDelete();
    const hard = httpMock.expectOne(`${base}/hard`);
    expect(hard.request.body).toEqual({ ids: ['e1'] });
    hard.flush({ deleted: 1 });
    httpMock.expectOne(`${base}?page=1&limit=10&sort=name&order=asc`).flush(emptyPage(1, 0, 0));
  });

  it('sorting by the same column twice flips the order', () => {
    component.sortBy('category');
    httpMock.expectOne(`${base}?page=1&limit=10&sort=category&order=asc`).flush(emptyPage(1, 0, 0));
    component.sortBy('category');
    httpMock
      .expectOne(`${base}?page=1&limit=10&sort=category&order=desc`)
      .flush(emptyPage(1, 0, 0));
    expect(component.order()).toBe('desc');
  });

  // El catálogo solo se ordena por nombre o categoría: el backend rechaza otros campos
  it('offers only name and category as sortable columns', () => {
    const headers = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('thead th'),
    ).map((th) => th.textContent ?? '');

    expect(headers.some((header) => header.includes('Series'))).toBe(false);
    expect(headers.some((header) => header.includes('Repeticiones'))).toBe(false);
    expect(
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('thead th button')).map(
        (button) => (button.textContent ?? '').replace('▲', '').replace('▼', '').trim(),
      ),
    ).toEqual(['Nombre', 'Categoría']);
  });

  it('sorts only by name or category when a header is clicked', () => {
    const buttons = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('thead th button'),
    );
    const sorts: string[] = [];

    for (const button of buttons) {
      button.click();
      const request = httpMock.expectOne((req) => req.url === base && req.params.has('sort'));
      sorts.push(request.request.params.get('sort') ?? '');
      request.flush(emptyPage(1, 0, 0));
    }

    expect(sorts).toEqual(['name', 'category']);
  });

  it('renders only the catalogue columns in each row', () => {
    component.exercises.set([{ _id: 'e9', name: 'Plancha', category: 'CORE' }]);
    fixture.detectChanges();

    const row = (fixture.nativeElement as HTMLElement).querySelector('tbody tr');
    expect(row?.querySelectorAll('td').length).toBe(4);
    expect(row?.textContent).toContain('Plancha');
    expect(row?.textContent).toContain('Core');
  });

  it('shows a thumbnail for exercises with an image and a gap for those without', () => {
    component.exercises.set([
      {
        _id: 'e1',
        name: 'Plancha',
        category: 'CORE',
        mediaUrl: 'http://files/p.png',
        mediaType: 'IMAGE',
      },
      { _id: 'e2', name: 'Dominadas', category: 'BACK' },
    ]);
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr');
    expect(rows[0].querySelector('img')?.getAttribute('src')).toBe('http://files/p.png');
    expect(rows[1].querySelector('img')).toBeNull();
    expect(rows[1].querySelector('.thumb-empty')).not.toBeNull();
    expect(rows[0].querySelectorAll('td').length).toBe(4);
  });

  it('shows the English name under the name, and nothing extra when there is none', () => {
    component.exercises.set([
      { _id: 'e1', name: 'Plancha', nameEn: 'Plank', nameCa: 'Planxa', category: 'CORE' },
      { _id: 'e2', name: 'Dominadas', nameEn: null, nameCa: null, category: 'BACK' },
      { _id: 'e3', name: 'Press', category: 'CHEST' },
    ]);
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr');
    expect(rows[0].querySelector('.name-en')?.textContent?.trim()).toBe('Plank');
    expect(rows[0].textContent).not.toContain('Planxa');
    expect(rows[1].querySelector('.name-en')).toBeNull();
    expect(rows[2].querySelector('.name-en')).toBeNull();
    expect(rows[0].querySelectorAll('td').length).toBe(4);
  });

  it('marks imported exercises and those with their own image, and nothing for manual ones', () => {
    component.exercises.set([
      { _id: 'e1', name: 'Plancha', category: 'CORE', source: 'gymgifsdb', mediaCustom: false },
      { _id: 'e2', name: 'Dominadas', category: 'BACK', source: 'gymgifsdb', mediaCustom: true },
      { _id: 'e3', name: 'Press', category: 'CHEST', source: 'manual', mediaCustom: true },
      { _id: 'e4', name: 'Remo', category: 'BACK', source: 'manual' },
      { _id: 'e5', name: 'Curl', category: 'ARMS' },
    ]);
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr');
    const badges = (i: number) =>
      Array.from(rows[i].querySelectorAll('.badge-source, .badge-media')).map((b) =>
        b.textContent?.trim(),
      );
    expect(badges(0)).toEqual(['Importado']);
    expect(badges(1)).toEqual(['Importado', 'Imagen propia']);
    expect(badges(2)).toEqual(['Imagen propia']);
    expect(badges(3)).toEqual([]);
    expect(badges(4)).toEqual([]);
    expect(rows[1].querySelectorAll('td').length).toBe(4);
  });

  it('spans the empty state across the four columns', () => {
    const empty = (fixture.nativeElement as HTMLElement).querySelector('td.empty');
    expect(empty?.getAttribute('colspan')).toBe('4');
    expect(empty?.textContent?.trim()).toBe('No hay ejercicios');
  });
});
