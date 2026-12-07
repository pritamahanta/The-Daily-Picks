"""Run one background receipt sync pass for opted-in accounts."""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_engine
from app.gmail.models import GmailConnection
from app.gmail.oauth import gmail_config
from app.gmail.receipt_import import import_receipts_for_user


def main() -> int:
    if gmail_config() is None:
        print("Gmail is not configured.")
        return 1
    statement = select(GmailConnection.user_id, GmailConnection.receipt_sync_token).where(
        GmailConnection.receipt_sync_token.is_not(None)
    )
    with Session(get_engine()) as session:
        accounts = session.execute(statement).all()

    added = already_present = skipped = deferred = failed = 0
    for user_id, sync_token in accounts:
        try:
            result = import_receipts_for_user(user_id, sync_token=sync_token)
        except HTTPException as error:
            if error.status_code == 409:
                deferred += 1
            else:
                failed += 1
        except SQLAlchemyError:
            failed += 1
        else:
            added += result.added
            already_present += result.already_present
            skipped += result.skipped

    print(
        f"Gmail sync checked {len(accounts)} opted-in accounts. "
        f"Added {added}, already present {already_present}, skipped {skipped}, "
        f"deferred {deferred}, failed {failed}."
    )
    return int(failed > 0)


if __name__ == "__main__":
    raise SystemExit(main())
