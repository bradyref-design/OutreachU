# Coach contact collector

Reads public college athletics staff pages and writes a contacts CSV.

    pip install -r requirements.txt
    python3 collect.py schools.csv contacts.csv

Each row in `schools.csv` is one staff page. The collector reads it only when
`terms` is `ok`. Set that after checking the site's terms of use; `review` means
the check raised a question or has not been settled.

`email_status` tells you how far to trust each address: `posted`, `guessed`,
`shared` or `none`. A guess is made only when at least 3 listed addresses at
that school, and 75% of them, follow the same pattern. `email_note` gives the basis.

Tests: `python3 -m pytest`
