"""Contracts for playlists, syllabus mapping and study groups (blueprint v1.1 P2/P3)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.common import Input, Output
from app.schemas.resources import ResourceCard

# ------------------------------------------------------------------------------------------------ playlists
ItemKind = Literal["resource", "lesson", "quiz", "revision", "task"]
# What the learner sees: catalogue resources split by type into lecture / reading / practice.
ItemCategory = Literal["lecture", "reading", "practice", "lesson", "quiz", "revision", "task"]


class PlaylistCreate(Input):
    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    goal_id: uuid.UUID | None = None


class PlaylistUpdate(Input):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    goal_id: uuid.UUID | None = None


class PlaylistFromModule(Input):
    module_id: uuid.UUID
    title: str | None = Field(default=None, min_length=1, max_length=120)
    include_saved_resources: bool = True


class PlaylistItemCreate(Input):
    kind: ItemKind
    resource_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    title: str | None = Field(default=None, min_length=1, max_length=300,
                              description="Required for tasks; defaults to the resource or topic title otherwise.")
    note: str | None = Field(default=None, max_length=1000)
    minutes: int | None = Field(default=None, ge=1, le=1440)

    @model_validator(mode="after")
    def _shape(self) -> PlaylistItemCreate:
        if self.kind == "resource" and not self.resource_id:
            raise ValueError("resource_id is required for a resource item")
        if self.kind in ("lesson", "quiz", "revision") and not self.topic_id:
            raise ValueError(f"topic_id is required for a {self.kind} item")
        if self.kind == "task" and not self.title:
            raise ValueError("title is required for a task")
        return self


class PlaylistItemUpdate(Input):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    note: str | None = Field(default=None, max_length=1000)
    minutes: int | None = Field(default=None, ge=1, le=1440)
    done: bool | None = None


class PlaylistReorder(Input):
    item_ids: list[uuid.UUID] = Field(min_length=1, max_length=200,
                                      description="Every item id of the playlist, in the new order.")


class PlaylistItemOut(Output):
    id: uuid.UUID
    position: int
    kind: ItemKind
    category: ItemCategory
    title: str
    note: str | None
    minutes: int | None
    done_at: datetime | None
    resource_id: uuid.UUID | None
    topic_id: uuid.UUID | None
    topic_status: str | None = None
    resource: ResourceCard | None = None
    available: bool = Field(description="False when the resource or topic behind this item is gone or hidden.")


class PlaylistSummary(Output):
    id: uuid.UUID
    title: str
    description: str | None
    goal_id: uuid.UUID | None
    item_count: int
    done_count: int
    total_minutes: int
    categories: dict[str, int]
    created_at: datetime
    updated_at: datetime


class PlaylistDetail(PlaylistSummary):
    items: list[PlaylistItemOut]


# ------------------------------------------------------------------------------------------------ syllabus
SyllabusKind = Literal["exam", "board", "university", "custom"]


class SyllabusUnitIn(Input):
    code: str | None = Field(default=None, max_length=40)
    title: str = Field(min_length=1, max_length=300)
    keywords: list[str] = Field(default_factory=list, max_length=40)


class SyllabusCreate(Input):
    title: str = Field(min_length=1, max_length=160)
    exam: str | None = Field(default=None, max_length=160)
    kind: SyllabusKind = "custom"
    text: str | None = Field(default=None, max_length=20000,
                             description="A pasted syllabus: one unit or chapter per line; indented or bulleted "
                                         "lines under a unit become its sub-topics.")
    document_id: uuid.UUID | None = Field(default=None, description="Read the outline from a Vault document.")
    units: list[SyllabusUnitIn] | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _one_source(self) -> SyllabusCreate:
        given = [x for x in (self.text, self.document_id, self.units) if x]
        if len(given) != 1:
            raise ValueError("give exactly one of text, document_id or units")
        return self


class SyllabusUnitOut(Output):
    id: uuid.UUID
    position: int
    code: str | None
    title: str
    keywords: list[str]


class SyllabusSummary(Output):
    id: uuid.UUID
    title: str
    exam: str | None
    kind: SyllabusKind
    source_note: str | None
    built_in: bool
    unit_count: int
    created_at: datetime


class SyllabusDetail(SyllabusSummary):
    units: list[SyllabusUnitOut]


class GoalSyllabusSet(Input):
    syllabus_id: uuid.UUID | None


class SyllabusLink(Input):
    unit_id: uuid.UUID
    topic_id: uuid.UUID
    linked: bool


UnitStatus = Literal["unmatched", "planned", "in_progress", "completed"]


class MappedTopic(Output):
    topic_id: uuid.UUID
    title: str
    status: str
    band: str
    mastery_score: float | None
    match: Literal["auto", "manual"]
    score: float


class UnitCoverage(Output):
    unit: SyllabusUnitOut
    status: UnitStatus
    weak: bool = Field(description="A mapped topic was assessed and is still developing.")
    mastery_score: float | None
    topics: list[MappedTopic]
    saved_resources: int


class UnplacedTopic(Output):
    topic_id: uuid.UUID
    title: str
    status: str


class SyllabusCoverage(Output):
    goal_id: uuid.UUID
    syllabus: SyllabusSummary
    has_roadmap: bool
    units: list[UnitCoverage]
    units_total: int
    units_matched: int
    units_completed: int
    weak_units: int
    coverage_percent: int
    unplaced_topics: list[UnplacedTopic] = Field(description="Roadmap topics that match no syllabus unit.")


# ------------------------------------------------------------------------------------------------ groups
GroupRole = Literal["owner", "mentor", "member"]


class GroupCreate(Input):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)


class GroupUpdate(Input):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    invites_open: bool | None = None
    new_invite_code: bool = Field(default=False, description="Replace the invite code; the old one stops working.")


class GroupJoin(Input):
    code: str = Field(min_length=6, max_length=16)


class MemberUpdate(Input):
    role: GroupRole = Field(description="Giving 'owner' transfers ownership; the old owner becomes a mentor.")


class GroupPermissions(Output):
    manage: bool = Field(description="Rename, invite settings, roles, remove members, delete (owner).")
    invite: bool = Field(description="See and share the invite code (owner and mentors).")
    moderate: bool = Field(description="Remove anyone's share (owner and mentors).")


class GroupSummary(Output):
    id: uuid.UUID
    name: str
    description: str | None
    role: GroupRole
    member_count: int
    share_count: int
    invite_code: str | None
    invites_open: bool
    created_at: datetime


class GroupMemberOut(Output):
    user_id: uuid.UUID
    name: str
    avatar: str | None
    role: GroupRole
    joined_at: datetime
    is_you: bool


class GroupShareCreate(Input):
    kind: Literal["roadmap", "playlist"]
    goal_id: uuid.UUID | None = None
    playlist_id: uuid.UUID | None = None
    show_progress: bool = True
    allow_copy: bool = True
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _target(self) -> GroupShareCreate:
        if self.kind == "roadmap" and (not self.goal_id or self.playlist_id):
            raise ValueError("a roadmap share needs goal_id only")
        if self.kind == "playlist" and (not self.playlist_id or self.goal_id):
            raise ValueError("a playlist share needs playlist_id only")
        return self


class GroupShareOut(Output):
    id: uuid.UUID
    group_id: uuid.UUID
    kind: Literal["roadmap", "playlist"]
    title: str
    sharer_id: uuid.UUID
    sharer_name: str
    note: str | None
    show_progress: bool
    allow_copy: bool
    progress_percent: int | None
    item_count: int
    created_at: datetime
    can_remove: bool
    is_yours: bool


class GroupDetail(GroupSummary):
    permissions: GroupPermissions
    members: list[GroupMemberOut]
    shares: list[GroupShareOut]


class SharedTopic(Output):
    title: str
    objective: str
    estimated_minutes: int
    status: str | None
    band: str | None


class SharedModule(Output):
    title: str
    description: str | None
    topics: list[SharedTopic]


class SharedRoadmap(Output):
    goal_title: str
    exam_target: str | None
    title: str
    summary: str | None
    total_minutes: int
    modules: list[SharedModule]


class SharedPlaylistItem(Output):
    position: int
    category: ItemCategory
    title: str
    note: str | None
    minutes: int | None
    done: bool | None
    resource: ResourceCard | None


class SharedPlaylist(Output):
    title: str
    description: str | None
    items: list[SharedPlaylistItem]


class GroupShareView(Output):
    share: GroupShareOut
    roadmap: SharedRoadmap | None = None
    playlist: SharedPlaylist | None = None


class CopyResult(Output):
    kind: Literal["roadmap", "playlist"]
    playlist_id: uuid.UUID | None = None
    goal_id: uuid.UUID | None = None
    roadmap_id: uuid.UUID | None = None
