import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteAccount } from '../../api/customer.api';
import { AuthContext, type AuthContextValue } from '../../context/auth-context';
import type { User } from '../../types/auth';
import { DeleteAccount } from './DeleteAccount';

vi.mock('../../api/customer.api', () => ({ deleteAccount: vi.fn() }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

const logout = vi.fn().mockResolvedValue(undefined);
const show = (role: User['role']) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: { id: '1', role } as User, status: 'authenticated', logout } as unknown as AuthContextValue}>
        <DeleteAccount />
      </AuthContext.Provider>
    </MemoryRouter>,
  );

describe('DeleteAccount', () => {
  beforeEach(() => vi.clearAllMocks());

  it('needs the password, then deletes and logs out', async () => {
    vi.mocked(deleteAccount).mockResolvedValue(undefined);
    show('customer');
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    const confirm = screen.getByRole('button', { name: 'Delete for good' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'secret123' } });
    fireEvent.submit(document.getElementById('delete-account')!);
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(deleteAccount).toHaveBeenCalledWith('secret123');
  });

  it('stays logged in when the server refuses', async () => {
    vi.mocked(deleteAccount).mockRejectedValue(new Error('open work'));
    show('tailor');
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'secret123' } });
    fireEvent.submit(document.getElementById('delete-account')!);
    await waitFor(() => expect(deleteAccount).toHaveBeenCalled());
    expect(logout).not.toHaveBeenCalled();
  });

  it('is not offered to admins', () => {
    show('admin');
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
  });
});
