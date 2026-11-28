# Deploy the backend on PythonAnywhere

1. Bash console: `git clone https://github.com/nirghos/Nirghos-Hotel-Management-ERP.git && cd Nirghos-Hotel-Management-ERP/BE`
2. `mkvirtualenv hotel --python=python3.10 && pip install -r requirements.txt`
3. Databases tab -> create a MySQL database. Copy `.env.example` to `.env` and set:
   `DEBUG=False`, a long random `SECRET_KEY`, `ALLOWED_HOSTS=<user>.pythonanywhere.com`,
   `CORS_ALLOWED_ORIGINS=https://<your-frontend-domain>`,
   `DATABASE_URL=mysql://<user>:<dbpassword>@<user>.mysql.pythonanywhere-services.com/<user>$hotel`
4. `python manage.py migrate && python manage.py collectstatic --noinput && python manage.py seed`
5. Web tab -> Add new web app (Manual configuration) -> set virtualenv path, source code `.../BE`,
   and in the WSGI file: `import sys; sys.path.insert(0, '/home/<user>/Nirghos-Hotel-Management-ERP/BE')`
   `os.environ['DJANGO_SETTINGS_MODULE']='config.settings'` then `from config.wsgi import application`.
   Static mapping: `/static/` -> `.../BE/staticfiles`.
6. Reload. Check `https://<user>.pythonanywhere.com/` returns `{"status":"ok"}` and `/api/docs/` loads.
7. Frontend: set `NEXT_PUBLIC_API_URL=https://<user>.pythonanywhere.com/api/v1` and deploy FE (Vercel/Netlify).
8. **Change the demo admin password** (`admin` / `Admin@12345`) immediately; never commit `.env`.
