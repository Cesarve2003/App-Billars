import { Redirect } from 'expo-router';
import { useSession } from '@/context/session';

export default function IndexScreen() {
  const { session } = useSession();

  return <Redirect href={session ? '/mesa' : '/acceso'} />;
}
