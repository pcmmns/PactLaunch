/** Everything that differs between Solana networks. Devnet is the only cluster that ships enabled. */
export interface Cluster {
  readonly id: 'devnet';
  readonly label: string;
  readonly rpcUrl: string;
  readonly genesisHash: string;
  readonly explorerSuffix: string;
}

export const DEVNET: Cluster = Object.freeze({
  id: 'devnet',
  label: 'devnet',
  rpcUrl: 'https://api.devnet.solana.com',
  genesisHash: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
  explorerSuffix: '?cluster=devnet',
});

/** The active cluster. Adding another cluster must go through the review in docs/MAINNET_DESIGN.md. */
export const ACTIVE: Cluster = DEVNET;

export const explorerUrl = (id: string, type = 'address', cluster: Cluster = ACTIVE) =>
  `https://explorer.solana.com/${type}/${id}${cluster.explorerSuffix}`;
