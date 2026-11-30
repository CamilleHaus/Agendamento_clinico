import { ApiError, apiGetOrApiError } from './api';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiGetOrApiError', () => {
  it('returns the body on success', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(apiGetOrApiError('/reports/occupancy?from=2027-01-04&to=2027-01-08')).resolves.toEqual({ ok: true });
  });

  it('throws an ApiError with the message of an invalid period (400)', async () => {
    const message = 'A data inicial (from) deve ser igual ou anterior à final (to).';
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message, statusCode: 400 }), { status: 400 }));
    const error = await apiGetOrApiError('/reports/occupancy?from=2027-01-08&to=2027-01-04').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).messages).toEqual([message]);
  });
});
