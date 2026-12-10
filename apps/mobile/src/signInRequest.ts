import { createContext } from 'react';

/** Opens sign-in and brings the member back to where they were. Null where no app shell provides it (tests, previews). */
export const SignInRequest = createContext<(() => void) | null>(null);
