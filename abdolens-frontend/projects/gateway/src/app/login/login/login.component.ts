import { Component, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { AuthService, LoginError } from '../../auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  loading = signal(false);
  errorVisible = signal(false);
  errorText = signal('Staff ID or password is incorrect.');
  // A note handed over by an app ("You are signed out.", "Your session has ended...")
  info = signal(new URLSearchParams(window.location.search).get('message'));
  showPassword = signal(false);

  form = this.fb.group({
    staffId: ['', Validators.required],
    password: ['', Validators.required],
  });

  constructor(private fb: FormBuilder, private auth: AuthService) {}

  togglePassword(): void {
    this.showPassword.update((v) => !v);
  }

  dismissError(): void {
    this.errorVisible.set(false);
  }

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.errorVisible.set(false);

    const { staffId, password } = this.form.getRawValue();

    try {
      const result = await this.auth.signIn(staffId!.trim(), password!);
      this.auth.redirectToApp(result);
    } catch (error) {
      this.errorText.set(error instanceof LoginError ? error.message : 'Sign in failed.');
      this.info.set(null);
      this.errorVisible.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}