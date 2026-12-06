import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { LoginResponse } from '../models';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  const logoutUrl = `${environment.apiUrl}/auth/logout`;

  const loginResponse: LoginResponse = {
    token: 'access-1',
    user: { _id: 'u1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('starts without a session', () => {
    expect(service.user()).toBeNull();
    expect(service.isLoggedIn()).toBe(false);
    expect(service.getToken()).toBeNull();
  });

  it('register() posts name, email and password and does not start a session', () => {
    service.register({ name: 'Ana', email: 'ana@example.com', password: 'seminari7' }).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/auth/register`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'seminari7',
    });
    req.flush({ user: { ...loginResponse.user, role: 'USER' } });

    expect(service.isLoggedIn()).toBe(false);
  });

  it('login() keeps the access token in memory only and sends the cookie flag', () => {
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`);
    expect(req.request.withCredentials).toBe(true);
    req.flush(loginResponse);

    expect(service.getToken()).toBe('access-1');
    expect(service.user()).toEqual(loginResponse.user);
    expect(service.isAdmin()).toBe(true);
    // Nada de tokens en el navegador: solo el usuario (sin secretos)
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('login() removes the token keys left in the browser by the previous version', () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');

    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('starting the app removes the token keys left by the previous version', () => {
    localStorage.setItem('token', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');

    TestBed.runInInjectionContext(() => new AuthService());

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('a failed login does not store anything', () => {
    service
      .login({ email: 'admin@example.com', password: 'mala12345' })
      .subscribe({ error: () => undefined });
    httpMock
      .expectOne(`${environment.apiUrl}/auth/admin/login`)
      .flush(
        { message: 'Email o contraseña incorrectos' },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(service.isLoggedIn()).toBe(false);
    expect(service.getToken()).toBeNull();
  });

  it('refresh() relies on the cookie: no body, withCredentials, token kept in memory', () => {
    let newToken = '';
    service.refresh().subscribe((token) => (newToken = token));

    const req = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({});
    req.flush({ token: 'access-2' });

    expect(newToken).toBe('access-2');
    expect(service.getToken()).toBe('access-2');
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('restoreSession() asks for a new token with the cookie when a user was left from before', async () => {
    localStorage.setItem('user', JSON.stringify(loginResponse.user));
    const restored = TestBed.runInInjectionContext(() => new AuthService());

    const done = restored.restoreSession();
    const req = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(req.request.withCredentials).toBe(true);
    req.flush({ token: 'access-2' });
    await done;

    expect(restored.getToken()).toBe('access-2');
    expect(restored.isLoggedIn()).toBe(true);
  });

  it('restoreSession() closes the local session when the cookie is no longer valid', async () => {
    localStorage.setItem('user', JSON.stringify(loginResponse.user));
    const restored = TestBed.runInInjectionContext(() => new AuthService());

    const done = restored.restoreSession();
    httpMock
      .expectOne(`${environment.apiUrl}/auth/refresh`)
      .flush({ code: 'SESSION_REVOKED' }, { status: 401, statusText: 'Unauthorized' });
    await done;

    expect(restored.isLoggedIn()).toBe(false);
    expect(restored.getToken()).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('restoreSession() does not call the API for a visitor', async () => {
    await service.restoreSession();

    httpMock.expectNone(`${environment.apiUrl}/auth/refresh`);
    expect(service.isLoggedIn()).toBe(false);
  });

  it('logout() closes the session on the API with the access token, then clears it and goes to the login page', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();

    // Las rutas de /auth no las toca el interceptor: el token va puesto aquí
    const req = httpMock.expectOne(logoutUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-1');
    // withCredentials: el navegador manda la cookie y el backend la borra
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(service.user()).toBeNull();
    expect(service.getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() closes the local session even when the API fails', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();
    httpMock
      .expectOne(logoutUrl)
      .flush({ message: 'El token ha caducado' }, { status: 401, statusText: 'Unauthorized' });

    expect(service.isLoggedIn()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() closes the local session when the API answers with a server error', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();
    httpMock
      .expectOne(logoutUrl)
      .flush({ message: 'Error interno' }, { status: 500, statusText: 'Server Error' });

    expect(service.isLoggedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() does not wait for the API to answer before leaving', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();

    // La petición sigue sin respuesta y aun así la sesión local ya está cerrada
    const req = httpMock.expectOne(logoutUrl);
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-1');
    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(service.getToken()).toBeNull();
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('logout() does not call the API when there is no session', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    service.logout();

    httpMock.expectNone(logoutUrl);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() renews an expired access token and retries the logout once', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();

    // El access token había caducado: el servidor no cierra nada y responde 401
    httpMock
      .expectOne(logoutUrl)
      .flush(
        { message: 'El token ha caducado', code: 'TOKEN_EXPIRED' },
        { status: 401, statusText: 'Unauthorized' },
      );

    const refresh = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.body).toEqual({});
    refresh.flush({ token: 'access-2' });

    // Un solo reintento, ya con el token nuevo
    const retry = httpMock.expectOne(logoutUrl);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer access-2');
    retry.flush(null, { status: 204, statusText: 'No Content' });

    expect(httpMock.match(logoutUrl).length).toBe(0);
    expect(service.getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() does not retry when the renewal fails', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();

    httpMock
      .expectOne(logoutUrl)
      .flush(
        { message: 'El token ha caducado', code: 'TOKEN_EXPIRED' },
        { status: 401, statusText: 'Unauthorized' },
      );
    httpMock
      .expectOne(`${environment.apiUrl}/auth/refresh`)
      .flush(
        { message: 'La sesión ya no es válida', code: 'SESSION_REVOKED' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // Sin bucle: si la renovación falla no se vuelve a intentar el logout
    expect(httpMock.match(logoutUrl).length).toBe(0);
    expect(service.getToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('logout() does not renew the token when the API answers another 401', () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.login({ email: 'admin@example.com', password: 'seminari7' }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/admin/login`).flush(loginResponse);

    service.logout();

    httpMock
      .expectOne(logoutUrl)
      .flush(
        { message: 'La sesión ya no es válida', code: 'SESSION_REVOKED' },
        { status: 401, statusText: 'Unauthorized' },
      );

    // Renovar no arregla una sesión revocada
    httpMock.expectNone(`${environment.apiUrl}/auth/refresh`);
    expect(service.getToken()).toBeNull();
  });
});
