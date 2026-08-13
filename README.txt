GROW AUTH FRONTEND

Files:
  views/signup.ejs
  views/login.ejs
  public/css/auth.css

Your existing layout owns the navbar/footer, so these pages contain only page content.

Add this stylesheet to your layout/page:
<link rel="stylesheet" href="/css/auth.css">

Backend contracts already prepared:
POST /signup
  name
  email
  password

POST /login
  email
  password

No JavaScript is required yet. CSS handles the subtle interaction.
