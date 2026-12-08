import { apiFetch } from "@/lib/apiClient";

export interface CreateUserProfileRequest {
    firstName: string;
    email: string;
}

export function createUserProfile(request: CreateUserProfileRequest) {
    return apiFetch<void>("/api/users", {
        method: "POST",
        body: JSON.stringify(request),
    });
}
