import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, map, tap } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  LoginRequest,
  LoginResponse,
  RefreshResponse,
  RegisterRequest,
  RegisterResponse,
  User,
} from '../models';

// Único dato que queda en localStorage: el usuario (nombre, email, rol), sin ningún token.
// Sirve de pista al recargar la página: si hay usuario, intento recuperar la sesión con la cookie.
const USER_KEY = 'user';

// Dónde vive cada token (el README lo explica con más detalle):
//  - El refresh token va en una cookie HttpOnly que pone y borra el backend. JavaScript no puede
//    leerla, así que un script inyectado (XSS) no se la lleva. Por eso las llamadas a /auth van con
//    withCredentials: true, para que el navegador la envíe.
//  - El access token solo vive en memoria (una variable de este servicio): recargar la página lo
//    pierde, y se recupera pidiendo uno nuevo a /auth/refresh con la cookie.

// La versión anterior guardaba aquí los dos tokens. Un navegador con sesión antigua los conserva
// (el refresh token sería legible por un XSS), así que se borran al arrancar y en cada login.
function removeLegacyTokens(): void {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
}

// Al arrancar la app, recupero el usuario que dejó guardado el último login
function readStoredUser(): User | null {
  const stored = localStorage.getItem(USER_KEY);
  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored) as User;
  } catch {
    // Si alguien ha tocado el valor a mano y no es JSON, es como no tener sesión
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private baseUrl = `${environment.apiUrl}/auth`;

  // El usuario con sesión, o null si no hay sesión. Es privado y modificable aquí dentro;
  // fuera solo se puede leer (asReadonly), así nadie cambia la sesión sin pasar por este servicio
  private currentUser = signal<User | null>((removeLegacyTokens(), readStoredUser()));

  // El access token, solo en memoria
  private accessToken: string | null = null;
  readonly user = this.currentUser.asReadonly();

  // computed: se recalculan solos cada vez que cambia el usuario
  readonly isLoggedIn = computed(() => this.currentUser() !== null);
  readonly isAdmin = computed(() => this.currentUser()?.role === 'ADMIN');

  /** POST /auth/register. No inicia sesión: la API no devuelve token y hay que hacer login */
  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.baseUrl}/register`, data);
  }

  /** POST /auth/admin/login. Es el login del backoffice: solo entra un ADMIN (un USER recibe 403).
   *  Si va bien, guarda el access token en memoria y el usuario; el backend pone la cookie */
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.baseUrl}/admin/login`, credentials, { withCredentials: true })
      .pipe(
        // tap: hago algo con la respuesta sin cambiarla; el componente la sigue recibiendo igual
        tap((response) => {
          this.accessToken = response.token;
          removeLegacyTokens();
          localStorage.setItem(USER_KEY, JSON.stringify(response.user));
          this.currentUser.set(response.user);
        }),
      );
  }

  /** POST /auth/refresh. Pide un access token nuevo con la cookie y lo guarda en memoria */
  refresh(): Observable<string> {
    return this.refreshToken().pipe(tap((token) => (this.accessToken = token)));
  }

  /**
   * POST /auth/refresh sin tocar la sesión: el navegador manda la cookie, el body va vacío.
   * Lo usa el logout, que ya ha borrado la sesión local cuando la respuesta llega.
   */
  private refreshToken(): Observable<string> {
    return this.http
      .post<RefreshResponse>(`${this.baseUrl}/refresh`, {}, { withCredentials: true })
      .pipe(
        // map: de la respuesta { token } me quedo solo con el texto del token
        map((response) => response.token),
      );
  }

  /**
   * Al arrancar la app: si el último login dejó un usuario, pide un access token nuevo con la
   * cookie. Si la cookie ya no vale, cierra la sesión local. Nunca falla: el que arranca es
   * app.config (provideAppInitializer) y la app debe abrir igual, con o sin sesión.
   */
  async restoreSession(): Promise<void> {
    if (!this.currentUser()) {
      return;
    }

    try {
      await firstValueFrom(this.refresh());
    } catch {
      this.clearSession();
    }
  }

  /** Cierra la sesión: avisa a la API, borra lo guardado y lleva al login */
  logout(): void {
    const token = this.getToken();

    // El interceptor no pone la cabecera en las rutas de /auth, así que va puesta aquí. La API
    // sube la versión de tokens del usuario, con lo que el access token y el refresh token
    // dejan de valer, también en los demás dispositivos donde tuviera la sesión abierta.
    // No espero la respuesta: si falla o no contesta, la sesión local se cierra igual.
    if (token) {
      this.postLogout(token).subscribe({
        error: (error) => {
          // Si el access token ya había caducado el servidor no ha cerrado nada, y la sesión
          // seguiría viva hasta que caduque el refresh token. Renovamos y repetimos UNA vez.
          // Con cualquier otro código (sesión revocada, token inválido) renovar no arregla nada.
          const expired = error?.error?.code === 'TOKEN_EXPIRED';

          if (expired) {
            this.refreshToken().subscribe({
              next: (fresh) => this.postLogout(fresh).subscribe({ error: () => undefined }),
              // Si la renovación falla tampoco hay nada más que hacer: la sesión local ya no está
              error: () => undefined,
            });
          }
        },
      });
    }

    this.clearSession();
    this.router.navigate(['/login']);
  }

  /**
   * POST /auth/logout con un access token concreto: sube la versión de tokens del usuario y el
   * backend borra la cookie (por eso va con withCredentials)
   */
  private postLogout(token: string): Observable<void> {
    return this.http.post<void>(
      `${this.baseUrl}/logout`,
      {},
      { headers: { Authorization: `Bearer ${token}` }, withCredentials: true },
    );
  }

  /** Borra el access token y el usuario: la sesión local deja de existir */
  private clearSession(): void {
    this.accessToken = null;
    localStorage.removeItem(USER_KEY);
    this.currentUser.set(null);
  }

  /** El access token en memoria, o null si no hay sesión. Lo usa el interceptor */
  getToken(): string | null {
    return this.accessToken;
  }
}
