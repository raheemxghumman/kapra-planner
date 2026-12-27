import { useState } from 'react';
import { useNavigate } from 'react-router';
import { deleteAccount } from '../../api/customer.api';
import { useAction } from '../../hooks/useAction';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Panel } from '../ui/Panel';
import { TextField } from '../ui/TextField';

/** What stays after the account is gone, in words that fit each kind of user. */
const KEPT = {
  customer: 'Tailors and brands keep the records of finished orders, without your name, phone or address.',
  tailor: 'Your shop leaves the map. Customers keep the records of their finished bookings.',
  brand: 'Your brand stays in the catalogue, but it is no longer linked to you.',
  admin: '',
};

/** "Delete my account" with a password check. The server refuses while paid work is still open. */
export function DeleteAccount() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');

  const close = () => {
    setOpen(false);
    setPassword('');
  };
  const remove = useAction(async () => {
    await deleteAccount(password);
    // Leave the private page first, otherwise its guard would send us to the login page.
    navigate('/', { replace: true });
    await logout();
    toast({ title: 'Your account was deleted' });
  });

  if (!user || user.role === 'admin') return null;

  return (
    <Panel
      eyebrow="Danger zone"
      title="Delete my account"
      className="mt-6"
      actions={
        <Button size="sm" variant="danger" onClick={() => setOpen(true)}>
          Delete account
        </Button>
      }
    >
      <p className="max-w-2xl text-sm text-muted">This removes your details, photos and saved items for good. {KEPT[user.role]} Finish or cancel open bookings and orders first.</p>

      <Modal
        open={open}
        onClose={close}
        title="Delete your account?"
        description="This cannot be undone."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={close}>
              Keep it
            </Button>
            <Button type="submit" form="delete-account" variant="danger" size="sm" loading={remove.running} disabled={!password}>
              Delete for good
            </Button>
          </>
        }
      >
        <form
          id="delete-account"
          onSubmit={(event) => {
            event.preventDefault();
            remove.run();
          }}
        >
          <TextField label="Your password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </form>
      </Modal>
    </Panel>
  );
}
