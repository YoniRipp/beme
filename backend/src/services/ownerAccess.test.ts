/**
 * Private mode (OWNER_EMAIL): the deployment belongs to one account. No sign-ups, no other
 * sign-ins, and social sign-in must refuse *before* it can create an account.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFindByEmail = vi.fn();
const mockCreate = vi.fn();
const mockFindOrCreateProviderUser = vi.fn();
const mockWithTransaction = vi.fn();

vi.mock('../config/index.js', () => ({
  config: {
    googleClientId: 'trackvibe-web.apps.googleusercontent.com',
    jwtSecret: 'test-jwt-secret',
    sessionTtlMs: 365 * 24 * 60 * 60 * 1000,
    frontendOrigin: 'http://localhost:5173',
    isRedisConfigured: false,
    ownerEmail: undefined as string | undefined,
  },
}));

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken() {
      throw new Error('not used: these tests take the access-token branch');
    }
  },
}));

vi.mock('../models/user.js', () => ({
  findByEmail: (...args: unknown[]) => mockFindByEmail(...args),
  create: (...args: unknown[]) => mockCreate(...args),
  findOrCreateProviderUser: (...args: unknown[]) => mockFindOrCreateProviderUser(...args),
  rowToUser: (row: Record<string, unknown>) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  }),
}));

vi.mock('../db/pool.js', () => ({ getPool: () => ({ query: vi.fn() }) }));
vi.mock('../db/transaction.js', () => ({
  withTransaction: (...args: unknown[]) => mockWithTransaction(...args),
}));
vi.mock('../events/publish.js', () => ({ publishEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../lib/keyValueStore.js', () => ({
  kvGet: vi.fn(),
  kvSet: vi.fn(),
  kvDelete: vi.fn(),
  kvGetAndDelete: vi.fn(),
}));
vi.mock('../lib/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { config } = await import('../config/index.js');
const { isAllowedAccount, isPrivateMode } = await import('../lib/ownerAccess.js');
const { register, login, loginWithGoogle, forgotPassword } = await import('./auth.js');
const { ForbiddenError } = await import('../errors.js');

const GOOGLE_CLIENT_ID = 'trackvibe-web.apps.googleusercontent.com';
const fetchMock = vi.fn();

function stubGoogleIdentity(email: string) {
  fetchMock.mockImplementation(async (url: string) => {
    const body = String(url).startsWith('https://oauth2.googleapis.com/tokeninfo')
      ? { aud: GOOGLE_CLIENT_ID, azp: GOOGLE_CLIENT_ID, sub: 'google-123' }
      : { id: 'google-123', email, given_name: 'Some', family_name: 'One' };
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  });
}

function setOwner(email: string | undefined) {
  (config as { ownerEmail?: string }).ownerEmail = email;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  setOwner(undefined);
  vi.unstubAllGlobals();
});

describe('isAllowedAccount', () => {
  it('allows everyone when OWNER_EMAIL is unset', () => {
    expect(isPrivateMode()).toBe(false);
    expect(isAllowedAccount('anyone@example.com')).toBe(true);
    expect(isAllowedAccount(undefined)).toBe(true);
  });

  it('allows only the owner, ignoring case and surrounding space', () => {
    setOwner('owner@example.com');
    expect(isPrivateMode()).toBe(true);
    expect(isAllowedAccount(' Owner@Example.COM ')).toBe(true);
    expect(isAllowedAccount('someone@example.com')).toBe(false);
    expect(isAllowedAccount('')).toBe(false);
    expect(isAllowedAccount(undefined)).toBe(false);
  });
});

describe('register', () => {
  it('is closed in private mode, before anything is hashed or written', async () => {
    setOwner('owner@example.com');

    await expect(
      register({ email: 'owner@example.com', password: 'Passw0rdOK', name: 'Owner' }),
    ).rejects.toThrow(ForbiddenError);
    expect(mockWithTransaction).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('still registers when OWNER_EMAIL is unset', async () => {
    mockWithTransaction.mockResolvedValue({ id: 'u1', email: 'new@example.com', name: 'New', role: 'user' });

    const result = await register({ email: 'new@example.com', password: 'Passw0rdOK', name: 'New' });

    expect(result.user.id).toBe('u1');
  });
});

describe('login', () => {
  it("refuses another account without touching its row (so not its lockout counter)", async () => {
    setOwner('owner@example.com');

    await expect(login('someone@example.com', 'whatever')).rejects.toThrow(ForbiddenError);
    expect(mockFindByEmail).not.toHaveBeenCalled();
  });

  it('lets the owner through to the normal password check', async () => {
    setOwner('owner@example.com');
    mockFindByEmail.mockResolvedValue(null);

    // Unknown row => the ordinary "invalid email or password", not the private-mode refusal.
    await expect(login('OWNER@example.com', 'whatever')).rejects.not.toThrow(ForbiddenError);
    expect(mockFindByEmail).toHaveBeenCalledWith('OWNER@example.com');
  });
});

describe('loginWithGoogle', () => {
  it('refuses another Google account before an account can be created for it', async () => {
    setOwner('owner@example.com');
    stubGoogleIdentity('someone@example.com');

    await expect(loginWithGoogle('ya29.token')).rejects.toThrow(ForbiddenError);
    expect(mockFindOrCreateProviderUser).not.toHaveBeenCalled();
  });

  it("signs the owner in with Google", async () => {
    setOwner('owner@example.com');
    stubGoogleIdentity('owner@example.com');
    mockFindOrCreateProviderUser.mockResolvedValue({
      id: 'owner-1',
      email: 'owner@example.com',
      name: 'Owner',
      role: 'admin',
    });

    const result = await loginWithGoogle('ya29.token');

    expect(result.user.id).toBe('owner-1');
  });
});

describe('forgotPassword', () => {
  it('sends nothing for another account, and answers exactly as for an unknown email', async () => {
    setOwner('owner@example.com');

    await expect(forgotPassword('someone@example.com')).resolves.toEqual({});
    expect(mockFindByEmail).not.toHaveBeenCalled();
  });
});
