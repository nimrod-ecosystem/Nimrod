"""team - THE DEVICE TEAM (note GX, rows 2.312, 2.317, 2.330): computers, Pis and phones in the house sharing work.

Version 1 (2026-11-28):
    store.py        the cards, the job table, the ping order and the batons (no network)
    coordinator.py  store.py over HTTP with the team key; the ping; check jobs; run by the Nimrod Helper (off by default)
    worker.py       one device's loop
    kiwix_dates.py  the first job kind: dated facts from Kiwix articles, checked by a second device
    flows.py        (HC 1) consensus, then review: draft x N -> review -> run -> approve, or run -> approve
    discover.py     USB, Bluetooth and house-network devices, found, not added

Tests, from web/:  py -3.13 -m unittest team.test_store team.test_coordinator team.test_kiwix_dates team.test_flows
                   team.test_discover
"""
