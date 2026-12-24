"""Command-line tasks: flask --app backend.app <command>"""
import click
from flask import Flask

from .services.content_repository import seed_content


def register_commands(app: Flask) -> None:
    @app.cli.command("seed-content")
    def seed():
        """Load data/*.json into the content tables (user data is not touched)."""
        counts = seed_content()
        click.echo(f"Seeded {counts['lessons']} lessons and {counts['puzzles']} puzzles.")
