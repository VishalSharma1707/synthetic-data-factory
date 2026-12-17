import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('App', () => {
  it('sends the token and shows who is signed in', async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { token: async () => 'abc' } },
      ],
    });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));

    const request = TestBed.inject(HttpTestingController).expectOne('/api/v1/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer abc');
    request.flush({ username: 'privacy', roles: ['PRIVACY_OFFICER'] });
    await fixture.whenStable();

    const who = fixture.nativeElement.querySelector('.who') as HTMLElement;
    expect(who.querySelector('strong')!.textContent).toBe('privacy');
    expect(who.textContent).toContain('Privacy Officer');
  });
});
