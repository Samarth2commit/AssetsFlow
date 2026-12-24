-- An asset confirmed missing closes its allocation as LOST, so history never claims it was returned.
ALTER TYPE "AllocationStatus" ADD VALUE 'LOST';
