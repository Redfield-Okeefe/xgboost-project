import React, {useEffect, useState} from 'react';
import {QueryClientProvider} from '@tanstack/react-query';
import {createWorkspaceQueryClient} from '../lib/queries';

// A new key/token mounts a new in-memory client. No authenticated data persists across logins.
export function WorkspaceQueryProvider({children}) {
  const [client] = useState(createWorkspaceQueryClient);
  useEffect(() => () => { client.clear(); }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
