# Coach contact collector

Reads public college athletics staff pages and writes a contacts CSV.

    pip install -r requirements.txt
    python3 collect.py schools.csv contacts.csv

Each row in `schools.csv` is one staff page. The collector reads it only when
`terms` is `ok`. Set that after checking the site's terms of use; `review` means
the check raised a question or has not been settled.

People whose email is not shown on the site are kept with a blank email.
Tests: `python3 -m pytest`
