"""Las credenciales de Cloudinary, en un solo lugar (antes repetidas en
routers/spot_admin.py y routers/spot_owner.py). Lo carga main.py al
arrancar: borrar fotos (spot_changes.destroy_cloudinary_images) y la
limpieza (uploads.py, blog_cleanup.py) lo necesitan."""
import os

import cloudinary
from dotenv import load_dotenv

load_dotenv()

cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
    api_key=os.getenv("CLOUDINARY_API_KEY"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET"),
)
