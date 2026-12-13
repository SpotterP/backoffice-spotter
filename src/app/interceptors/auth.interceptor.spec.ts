import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const exercisesUrl = `${environment.apiUrl}/exercises`;
  const refreshUrl = `${environment.apiUrl}/auth/refresh`;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    // El access token vive solo en memoria: la sesión se abre con un login de verdad
    TestBed.inject(AuthService).login({ email: 'a@b.c', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush({
      token: 'access-1',
      user: { _id: 'u1', name: 'Admin', email: 'a@b.c', role: 'ADMIN' },
    });
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('adds the Authorization header with the stored token', () => {
    http.get(exercisesUrl).subscribe();

    const req = httpMock.expectOne(exercisesUrl);
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-1');
    req.flush({});
  });

  it('does not add the header to the /auth routes', () => {
    http.post(`${environment.apiUrl}/auth/login`, {}).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('renews an expired token and repeats the request with the new one', () => {
    let response: unknown;
    http.get(exercisesUrl).subscribe((res) => (response = res));

    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'TOKEN_EXPIRED', message: 'El token ha caducado' },
        { status: 401, statusText: 'Unauthorized' },
      );

    const refresh = httpMock.expectOne(refreshUrl);
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.body).toEqual({});
    refresh.flush({ token: 'access-2' });

    const retry = httpMock.expectOne(exercisesUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush({ exercises: [] });

    expect(response).toEqual({ exercises: [] });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('renews by code even when the message text is different', () => {
    let response: unknown;
    http.get(exercisesUrl).subscribe({ next: (res) => (response = res), error: () => undefined });

    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'TOKEN_EXPIRED', message: 'La sesión ha expirado, pero el código es el que manda' },
        { status: 401, statusText: 'Unauthorized' },
      );

    const refresh = httpMock.expectOne(refreshUrl);
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.body).toEqual({});
    refresh.flush({ token: 'access-2' });

    const retry = httpMock.expectOne(exercisesUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush({ exercises: [] });

    expect(response).toEqual({ exercises: [] });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('renews when the body carries only the code and no message', () => {
    let response: unknown;
    http.get(exercisesUrl).subscribe({ next: (res) => (response = res), error: () => undefined });

    httpMock
      .expectOne(exercisesUrl)
      .flush({ code: 'TOKEN_EXPIRED' }, { status: 401, statusText: 'Unauthorized' });

    const refresh = httpMock.expectOne(refreshUrl);
    refresh.flush({ token: 'access-2' });

    httpMock.expectOne(exercisesUrl).flush({ exercises: [] });

    expect(response).toEqual({ exercises: [] });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still renews when the body has no code but keeps the old message', () => {
    let response: unknown;
    http.get(exercisesUrl).subscribe({ next: (res) => (response = res), error: () => undefined });

    httpMock
      .expectOne(exercisesUrl)
      .flush({ message: 'El token ha caducado' }, { status: 401, statusText: 'Unauthorized' });

    const refresh = httpMock.expectOne(refreshUrl);
    refresh.flush({ token: 'access-2' });

    const retry = httpMock.expectOne(exercisesUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush({ exercises: [] });

    expect(response).toEqual({ exercises: [] });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('logs out when the session was revoked, without trying to renew', () => {
    let status = 0;
    http.get(exercisesUrl).subscribe({ error: (err) => (status = err.status) });

    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'SESSION_REVOKED', message: 'La sesión ya no es válida' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // El logout avisa también a la API; la sesión local se cierra igual
    httpMock
      .expectOne(`${environment.apiUrl}/auth/logout`)
      .flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectNone(refreshUrl);
    expect(status).toBe(401);
    expect(TestBed.inject(AuthService).getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logs out when the token cannot be renewed', () => {
    let failed = false;
    http.get(exercisesUrl).subscribe({ error: () => (failed = true) });

    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'TOKEN_EXPIRED', message: 'El token ha caducado' },
        { status: 401, statusText: 'Unauthorized' },
      );
    httpMock
      .expectOne(refreshUrl)
      .flush(
        { code: 'TOKEN_EXPIRED', message: 'El token ha caducado' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // El logout avisa también a la API; la sesión local se cierra igual
    httpMock
      .expectOne(`${environment.apiUrl}/auth/logout`)
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(failed).toBe(true);
    expect(TestBed.inject(AuthService).getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logs out on any other 401 without trying to renew', () => {
    http.get(exercisesUrl).subscribe({ error: () => undefined });

    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'TOKEN_INVALID', message: 'Token no válido' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // El logout avisa también a la API; la sesión local se cierra igual
    httpMock
      .expectOne(`${environment.apiUrl}/auth/logout`)
      .flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectNone(refreshUrl);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('a 401 from the logout call does not start another logout nor renew the token', () => {
    http.get(exercisesUrl).subscribe({ error: () => undefined });
    httpMock
      .expectOne(exercisesUrl)
      .flush(
        { code: 'TOKEN_INVALID', message: 'Token no válido' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // El logout pasa por la rama /auth del interceptor, así que su propio 401 no vuelve a entrar
    httpMock
      .expectOne(`${environment.apiUrl}/auth/logout`)
      .flush(
        { code: 'TOKEN_INVALID', message: 'Token no válido' },
        { status: 401, statusText: 'Unauthorized' },
      );

    httpMock.expectNone(`${environment.apiUrl}/auth/logout`);
    httpMock.expectNone(refreshUrl);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('lets other errors through without touching the session', () => {
    let status = 0;
    http.get(exercisesUrl).subscribe({ error: (err) => (status = err.status) });

    httpMock
      .expectOne(exercisesUrl)
      .flush({ message: 'Necesitas el rol admin' }, { status: 403, statusText: 'Forbidden' });

    expect(status).toBe(403);
    expect(TestBed.inject(AuthService).getToken()).toBe('access-1');
    expect(navigate).not.toHaveBeenCalled();
  });
});
