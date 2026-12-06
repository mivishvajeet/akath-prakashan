import { getAdminFirestore, getAdminFirestoreAccessStatus, verifyAdminFirestoreReadWrite } from '../src/server/firestoreAdmin';
import { migrateJsonSnapshotToFirestore } from '../src/server/firestoreMigration';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const db = getAdminFirestore();

  if (!db) {
    const status = getAdminFirestoreAccessStatus();
    console.error('❌ Cannot run Firestore migration: Admin Firestore is not configured.');
    if (status.lastReadWriteError) {
      console.error('Detail:', status.lastReadWriteError);
    }
    console.error('Requirement:', status.setupRequirement);
    process.exit(1);
  }

  const probe = await verifyAdminFirestoreReadWrite();
  if (!probe.capable) {
    console.error('❌ Server-side Firestore read/write check failed:', probe.error);
    process.exit(1);
  }

  const report = await migrateJsonSnapshotToFirestore({ db, dryRun });
  console.log(JSON.stringify(report, null, 2));

  if (report.status === 'failed') {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Migration script failed:', err);
  process.exit(1);
});

