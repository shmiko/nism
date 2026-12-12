# common-passwords.txt

Passwords that new passwords are checked against (ISM-2078, OWASP ASVS 5.0 V6.2.4).

Source: the NCSC "100k most used passwords" list from SecLists
(`Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt`,
https://github.com/danielmiessler/SecLists, MIT License, Copyright (c) 2018 Daniel Miessler).
Kept: entries of 8 or more characters, lower-cased, de-duplicated and sorted. The check
compares the lower-cased password, so case variants of a listed password are refused too.

When `PASSWORD_BREACH_CHECK` is on (the default), new passwords are also checked against
the Have I Been Pwned Pwned Passwords range API, which only ever receives the first five
characters of the password's SHA-1 hash (k-anonymity).
