export interface AuthUser {
    id: number;
    username: string | null;
    email: string | null;
    isPremium: boolean;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface RegisterRequest {
    username: string;
    email: string;
    password: string;
    acceptedTerms: true;
}

export interface AuthResponse {
    user: AuthUser;
}

export interface ForgotPasswordRequest {
    email: string;
}

export interface ResetPasswordValidateRequest {
    token: string;
}

export interface ResetPasswordValidateResponse {
    valid: boolean;
}

export interface ResetPasswordRequest {
    token: string;
    password: string;
    confirmation: string;
}

export interface MessageResponse {
    message: string;
}

export interface AuthErrorResponse {
    message: string;
    code?: string;
}
