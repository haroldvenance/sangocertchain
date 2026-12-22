/** Forme exacte renvoyée par `GET /api/public/verify/:id` et `POST /api/public/verify-file`. */
export interface VerifyResult {
  status:
    | 'AUTHENTIC_ACTIVE'
    | 'REVOKED'
    | 'REPLACED'
    | 'PENDING'
    | 'ALTERED'
    | 'UNKNOWN'
    | 'UNAVAILABLE';
  publicId?: string;
  integrity: 'CONFIRMED' | 'ALTERED' | 'NOT_CHECKED';
  reason?: 'BLOCKCHAIN_UNAVAILABLE' | 'PROOF_MISMATCH' | 'DOCUMENT_HASH_MISMATCH' | 'NO_REFERENCE_DOCUMENT' | string;
  issuer?: string;
  certificateType?: string;
  issueDate?: string;
  replacedBy?: string;
  publicPreviewAvailable?: boolean;
  proof?: {
    anchorStatus: string;
    transactionHash?: string | null;
    explorerUrl?: string | null;
    anchoredAt?: string | null;
    contractAddress?: string | null;
  };
  checkedAt: string;
}
