"""Run Gmail receipt sync for opted-in accounts."""

from argparse import ArgumentParser
from time import sleep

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
        f"deferred {deferred}, failed {failed}.",
        flush=True,
    )
    return int(failed > 0)


def cli() -> int:
    parser = ArgumentParser(description=__doc__)
    parser.add_argument(
        "--interval-minutes", type=int,
        help="Run immediately, then wait this many minutes between passes. Omit for one pass.",
    )
    interval = parser.parse_args().interval_minutes
    if interval is None:
        return main()
    if interval < 1:
        parser.error("--interval-minutes must be positive")
    if gmail_config() is None:
        print("Gmail is not configured.")
        return 1

    print(f"Gmail receipt sync is running with a {interval}-minute wait between passes.", flush=True)
    try:
        while True:
            try:
                main()
            except SQLAlchemyError:
                print("Could not query the receipt sync database. Retrying next pass.", flush=True)
            sleep(interval * 60)
    except KeyboardInterrupt:
        print("Gmail receipt sync stopped.", flush=True)
        return 0


if __name__ == "__main__":
    raise SystemExit(cli())
