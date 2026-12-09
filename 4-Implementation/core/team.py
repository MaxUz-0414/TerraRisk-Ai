"""
THE TEAM SECTION (landing page). Edit this list: it is the only place you need to change.

For each member:
  name      shown under the photo
  role      the job title (green text)
  focus     one short line about what they built
  photo     file name inside  static/img/team/   (jpg or png, square works best)
            If the file is missing, a coloured circle with the initials is shown instead.
  github, linkedin, email   optional links (leave "" to hide the icon)
"""
from django.templatetags.static import static

TEAM = [
    {
        "name": "Abduraimboy Murodullaev",
        "role": "Project Leader & Web Integration",
        "focus": "The Django website, the analysis service and how every part fits together.",
        "photo": "member1.jpg",
        "github": "", "linkedin": "", "email": "",
    },
    {
        "name": "Anvarjon Gulomov",
        "role": "Frontend Developer",
        "focus": "The landing page, the map, the results page and the admin dashboard interface.",
        "photo": "member2.jpg",
        "github": "", "linkedin": "", "email": "",
    },
    {
        "name": "Barsha Ghimire",
        "role": "Subscription & Billing Developer",
        "focus": "Accounts, plans, search credits, checkout and the PDF certificate.",
        "photo": "member3.jpg",
        "github": "", "linkedin": "", "email": "",
    },
    {
        "name": "Ramuna Sunwar",
        "role": "AI / Machine Learning Engineer",
        "focus": "The flood and landslide models, persona views, AI advice and the help chatbot.",
        "photo": "member4.jpg",
        "github": "", "linkedin": "", "email": "",
    },
    {
        "name": "Sayem Md Sajjudul Islam",
        "role": "Docker & Repository Engineer",
        "focus": "Containers, Docker Compose, nginx, the satellite service and the shared service library.",
        "photo": "member5.jpg",
        "github": "", "linkedin": "", "email": "",
    },
    {
        "name": "Md Farhad Hossain",
        "role": "Deployment Engineer",
        "focus": "CI/CD, the live server, HTTPS and the admin dashboard back end.",
        "photo": "member6.jpg",
        "github": "", "linkedin": "", "email": "",
    },
]


def team_members():
    """TEAM plus the two values the template needs: initials and the photo URL."""
    members = []
    for m in TEAM:
        words = m["name"].split()
        initials = (words[0][0] + (words[-1][0] if len(words) > 1 else "")).upper()
        members.append({**m, "initials": initials, "photo_url": static(f"img/team/{m['photo']}")})
    return members
