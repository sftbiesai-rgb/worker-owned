#!/usr/bin/env python3
"""
Send outreach emails via SMTP from sftbiesai@gmail.com.
Parses outreach-emails.html and sends individual emails by name/number.

Usage:
  python3 send-email.py --list                  # List all unsent emails
  python3 send-email.py --preview "Dean"        # Preview an email by name
  python3 send-email.py --send "Dean"           # Send one email by name
  python3 send-email.py --send 1                # Send by number from --list
  python3 send-email.py --draft "Dean"          # Save to Gmail Drafts to review and send there
"""

import argparse
import imaplib
import smtplib
import time
import sys
import re
import html
from email import message_from_bytes
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html.parser import HTMLParser
from pathlib import Path

SMTP_SERVER = "smtp.gmail.com"
SMTP_PORT = 587
FROM_EMAIL = "sftbiesai@gmail.com"
PASSWORD_FILE = Path(__file__).parent.parent / ".gmail-app-password"
HTML_FILE = Path(__file__).parent / "outreach-emails.html"


def load_password():
    return PASSWORD_FILE.read_text().strip()


def parse_emails():
    """Parse outreach-emails.html and return list of email entries (not DMs)."""
    html = HTML_FILE.read_text()

    # Find all email entries (ones with email-badge class, not DM/form badges)
    entries = []

    # Split by email divs
    # Match each card on its own, so a card without a Copy button (Bluesky posts)
    # can't make the pattern run on and swallow the next card
    cards = ['<div class="email">' + c for c in html.split('<div class="email">')[1:]]
    email_blocks = [m.groups() for c in cards for m in [re.match(
        r'<div class="email">\s*<h2>(.*?)</h2>\s*'
        r'<div class="meta">(.*?)</div>\s*'
        r'(?:<div class="subject">(.*?)</div>\s*)?'
        r'<div class="body"[^>]*>(.*?)</div>\s*'
        r'(?:<button class="send-btn[^"]*"[^>]*>[^<]*</button>\s*)?'
        r'<button class="copy-btn"',
        c, re.DOTALL
    )] if m]

    for h2, meta, subject, body in email_blocks:
        # Only include actual emails (with email-badge), skip DMs/forms
        if 'email-badge' not in h2:
            continue

        # Extract name
        name = re.sub(r'<span.*?</span>', '', h2).strip()

        # Extract email address from meta
        addr_match = re.search(r'[\w.+-]+@[\w.-]+\.\w+', meta)
        if not addr_match:
            continue
        to_email = addr_match.group()

        # Extract subject line
        subj = ''
        if subject:
            subj = re.sub(r'^Subject:\s*', '', subject.strip())

        # Clean up body HTML - keep it as HTML for the email
        body_html = body.strip()

        entries.append({
            'name': name,
            'to': to_email,
            'subject': subj,
            'body_html': body_html,
        })

    return entries


def to_text(body_html):
    """Plain-text part: links as 'text (url)', paragraphs as blank lines."""
    text = re.sub(r'<a[^>]*href="([^"]*)"[^>]*>(.*?)</a>', r'\2 (\1)', body_html)
    text = re.sub(r'<br\s*/?>', '\n', text)
    text = re.sub(r'</?p>', '\n', text)
    text = re.sub(r'<li>', '- ', text)
    text = re.sub(r'<[^>]+>', '', text)
    text = '\n'.join(line.strip() for line in text.split('\n'))
    return html.unescape(re.sub(r'\n{3,}', '\n\n', text).strip())


def build_message(entry):
    """The same HTML + plain-text message for sending and for drafts."""
    msg = MIMEMultipart('alternative')
    msg['From'] = FROM_EMAIL
    msg['To'] = entry['to']
    msg['Subject'] = entry['subject']
    html_body = f"""<html><body style="font-family: sans-serif; font-size: 14px; line-height: 1.6; color: #222;">
{entry['body_html']}
</body></html>"""
    msg.attach(MIMEText(to_text(entry['body_html']), 'plain'))
    msg.attach(MIMEText(html_body, 'html'))
    return msg


def preview_email(entry):
    """Print a preview of an email entry."""
    print(f"To:      {entry['to']}")
    print(f"From:    {FROM_EMAIL}")
    print(f"Subject: {entry['subject']}")
    print(f"Name:    {entry['name']}")
    print("---")
    text = to_text(entry['body_html'])
    print(text)


def send_email(entry):
    """Send a single email via SMTP."""
    password = load_password()

    msg = build_message(entry)

    with smtplib.SMTP(SMTP_SERVER, SMTP_PORT) as server:
        server.starttls()
        server.login(FROM_EMAIL, password)
        server.send_message(msg)

    print(f"Sent to {entry['to']} ({entry['name']})")


def save_draft(entry):
    """Put the message in Gmail's Drafts over IMAP (same app password), unsent."""
    msg = build_message(entry)
    with imaplib.IMAP4_SSL('imap.gmail.com') as imap:
        imap.login(FROM_EMAIL, load_password())
        # A "Re:" subject answers their latest email, so keep the draft in that thread.
        if entry['subject'].lower().startswith('re:'):
            imap.select('"[Gmail]/All Mail"', readonly=True)
            _, found = imap.search(None, 'FROM', f'"{entry["to"]}"')
            if found[0]:
                _, data = imap.fetch(found[0].split()[-1],
                                     '(BODY.PEEK[HEADER.FIELDS (MESSAGE-ID REFERENCES)])')
                head = message_from_bytes(data[0][1])
                mid = ' '.join((head['Message-ID'] or '').split())
                refs = ' '.join((head['References'] or '').split())
                if mid:
                    msg['In-Reply-To'] = mid
                    msg['References'] = f'{refs} {mid}'.strip()
        # Replace an earlier draft to the same address, so a redo doesn't pile up.
        imap.select('"[Gmail]/Drafts"')
        _, ids = imap.search(None, 'TO', f'"{entry["to"]}"')
        for mid in ids[0].split():
            imap.store(mid, '+FLAGS', '\\Deleted')
        if ids[0]:
            imap.expunge()
            print(f"Replaced {len(ids[0].split())} earlier draft(s) to {entry['to']}")
        status, _ = imap.append('"[Gmail]/Drafts"', '\\Draft',
                                imaplib.Time2Internaldate(time.time()), msg.as_bytes())
    if status != 'OK':
        print(f"Draft not saved: {status}")
        sys.exit(1)
    print(f"Saved to Drafts: {entry['to']} ({entry['name']})")


def find_entry(entries, query):
    """Find an entry by number or name substring."""
    # Try as number first
    try:
        idx = int(query) - 1
        if 0 <= idx < len(entries):
            return entries[idx]
        print(f"Number {query} out of range (1-{len(entries)})")
        sys.exit(1)
    except ValueError:
        pass

    # Search by name
    matches = [e for e in entries if query.lower() in e['name'].lower()]
    if len(matches) == 1:
        return matches[0]
    elif len(matches) > 1:
        print(f"Multiple matches for '{query}':")
        for m in matches:
            print(f"  - {m['name']} ({m['to']})")
        sys.exit(1)
    else:
        print(f"No match for '{query}'")
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description='Send outreach emails via SMTP')
    parser.add_argument('--list', action='store_true', help='List all unsent emails')
    parser.add_argument('--preview', type=str, help='Preview email by name or number')
    parser.add_argument('--send', type=str, help='Send email by name or number')
    parser.add_argument('--draft', type=str, help='Save email to Gmail Drafts by name or number')
    args = parser.parse_args()

    entries = parse_emails()

    if args.list:
        for i, e in enumerate(entries, 1):
            print(f"  {i}. {e['name']} — {e['to']}")
            print(f"     Subject: {e['subject']}")
        print(f"\n{len(entries)} emails ready to send")

    elif args.preview:
        entry = find_entry(entries, args.preview)
        preview_email(entry)

    elif args.send:
        entry = find_entry(entries, args.send)
        preview_email(entry)
        print("\n--- Sending... ---")
        send_email(entry)

    elif args.draft:
        entry = find_entry(entries, args.draft)
        preview_email(entry)
        print("\n--- Saving to Drafts... ---")
        save_draft(entry)

    else:
        parser.print_help()


if __name__ == '__main__':
    main()
