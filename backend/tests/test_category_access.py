from fastapi.testclient import TestClient

from tests.test_admin import admin_email  # noqa: F401  (fixture: Ana es admin)
from tests.test_entries import manual, setup_workspace
from tests.test_workspaces import join, user_id

TIMES = ("2026-10-05T08:00:00Z", "2026-10-05T09:00:00Z")


def team(make_client) -> tuple[TestClient, TestClient, TestClient, dict]:
    """Ana (dueña) con Bea y Carlos como miembros del espacio del setup."""
    ana = make_client("ana")
    ws = setup_workspace(ana)
    bea = make_client("bea")
    carlos = make_client("carlos")
    join(ana, bea, ws["wid"])
    join(ana, carlos, ws["wid"])
    return ana, bea, carlos, ws


def assign(owner: TestClient, ws: dict, category_id: str, *user_ids: str):
    return owner.put(
        f"/api/workspaces/{ws['wid']}/categories/{category_id}/members",
        json={"user_ids": list(user_ids)},
    )


def assigned(client: TestClient, ws: dict) -> dict[str, list[str]]:
    response = client.get(f"/api/workspaces/{ws['wid']}/categories")
    assert response.status_code == 200, response.text
    return {c["id"]: c["user_ids"] for c in response.json()}


def post_entry(client: TestClient, ws: dict, **overrides):
    return client.post(f"/api/workspaces/{ws['wid']}/entries", json=manual(ws, *TIMES, **overrides))


def test_label_sin_asignar_solo_la_usa_la_duena(make_client):
    ana, bea, _, ws = team(make_client)

    by_bea = post_entry(bea, ws)

    assert assigned(ana, ws) == {ws["acto"]: [], ws["gestion"]: []}
    assert by_bea.status_code == 422
    assert by_bea.json()["detail"] == "Esa label no está asignada a ti"
    assert post_entry(ana, ws).status_code == 201


def test_asignar_y_quitar(make_client):
    ana, bea, _, ws = team(make_client)
    bea_id = user_id(bea)

    response = assign(ana, ws, ws["acto"], bea_id)
    after_assign = assigned(ana, ws)
    reopened = assign(ana, ws, ws["acto"])

    assert response.status_code == 200, response.text
    assert response.json()["user_ids"] == [bea_id]
    assert after_assign[ws["acto"]] == [bea_id]
    assert reopened.json()["user_ids"] == []
    assert assigned(ana, ws)[ws["acto"]] == []


def test_los_miembros_ven_todas_las_labels_con_sus_asignados(make_client):
    """Hacen falta para poner nombre a registros antiguos; la app filtra los desplegables."""
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))

    assert assigned(carlos, ws)[ws["acto"]] == [user_id(bea)]


def test_solo_registra_con_la_label_quien_la_tiene_asignada(make_client):
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))

    by_bea = post_entry(bea, ws)
    by_carlos = post_entry(carlos, ws)

    assert by_bea.status_code == 201, by_bea.text
    assert by_carlos.status_code == 422
    assert by_carlos.json()["detail"] == "Esa label no está asignada a ti"


def test_cronometro_tambien_respeta_la_asignacion(make_client):
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))
    body = {k: v for k, v in manual(ws, *TIMES).items() if k not in ("start_at", "end_at")}

    response = carlos.post(f"/api/workspaces/{ws['wid']}/timer/start", json=body)

    assert response.status_code == 422


def test_la_duena_usa_todas_las_labels(make_client):
    ana, bea, _, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))

    assert post_entry(ana, ws).status_code == 201


def test_editar_un_registro_antiguo_tras_quitarle_la_label(make_client):
    """Como con una label archivada: lo que ya tiene se puede seguir editando."""
    ana, bea, _, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))
    assign(ana, ws, ws["gestion"], user_id(bea))
    entry = post_entry(bea, ws).json()
    assign(ana, ws, ws["acto"])

    retitled = bea.patch(f"/api/entries/{entry['id']}", json={"title": "Otro nombre"})
    moved = bea.patch(f"/api/entries/{entry['id']}", json={"category_id": ws["gestion"]})
    back = bea.patch(f"/api/entries/{entry['id']}", json={"category_id": ws["acto"]})

    assert retitled.status_code == 200, retitled.text
    assert moved.status_code == 200, moved.text
    assert back.status_code == 422


def test_solo_la_duena_asigna(make_client):
    _, bea, _, ws = team(make_client)

    assert assign(bea, ws, ws["acto"], user_id(bea)).status_code == 403


def test_no_se_asigna_a_quien_no_es_miembro(make_client):
    ana, _, _, ws = team(make_client)
    outsider = make_client("dani")

    response = assign(ana, ws, ws["acto"], user_id(outsider))

    assert response.status_code == 422
    assert assigned(ana, ws)[ws["acto"]] == []


def test_label_de_otro_espacio_da_404(make_client):
    ana, _, _, ws = team(make_client)
    other = setup_workspace(make_client("eva"))

    assert assign(ana, ws, other["acto"]).status_code == 404


def test_al_expulsar_se_le_quitan_sus_labels(make_client):
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea), user_id(carlos))

    ana.delete(f"/api/workspaces/{ws['wid']}/members/{user_id(bea)}")

    assert assigned(ana, ws)[ws["acto"]] == [user_id(carlos)]


def test_borrar_espacio_con_labels_asignadas(make_client):
    ana, bea, _, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))

    response = ana.delete(f"/api/workspaces/{ws['wid']}")

    assert response.status_code == 204, response.text


# --- Panel de admin: /admin/labels ---


def labels_page(client: TestClient, ws: dict, **data):
    path = f"/admin/labels?workspace_id={ws['wid']}"
    if data:
        return client.post(path, data=data, follow_redirects=False)
    return client.get(path, follow_redirects=False)


def test_admin_elige_espacio_y_ve_la_tabla(make_client, admin_email):  # noqa: F811
    ana, bea, _, ws = team(make_client)

    chooser = ana.get("/admin/labels", follow_redirects=False)
    table = labels_page(ana, ws)

    assert chooser.status_code == 200
    assert ws["wid"] in chooser.text
    assert table.status_code == 200
    assert "Acto 1" in table.text and "Bea" in table.text
    assert f'value="{ws["acto"]}:{user_id(ana)}"' not in table.text  # el dueño no sale


def test_admin_guarda_las_casillas(make_client, admin_email):  # noqa: F811
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["gestion"], user_id(carlos))

    response = labels_page(ana, ws, step="save", assign=[f"{ws['acto']}:{user_id(bea)}"])

    assert response.status_code == 200, response.text
    assert "Guardado." in response.text
    # Lo no marcado se queda sin nadie (solo la dueña).
    assert assigned(ana, ws) == {ws["acto"]: [user_id(bea)], ws["gestion"]: []}


def test_admin_no_asigna_a_quien_no_es_miembro(make_client, admin_email):  # noqa: F811
    ana, _, _, ws = team(make_client)
    outsider = make_client("dani")

    response = labels_page(ana, ws, step="save", assign=[f"{ws['acto']}:{user_id(outsider)}"])

    assert response.status_code == 400
    assert assigned(ana, ws)[ws["acto"]] == []


def test_admin_rellena_desde_el_historial(make_client, admin_email):  # noqa: F811
    ana, bea, carlos, ws = team(make_client)
    assign(ana, ws, ws["acto"], user_id(bea))
    post_entry(bea, ws)  # Bea ha usado Acto 1
    assign(ana, ws, ws["acto"])  # y luego se le quitó
    post_entry(ana, ws, category_id=ws["gestion"], subcategory_id=None)  # la dueña no cuenta
    assign(ana, ws, ws["acto"], user_id(carlos))  # lo que ya había se conserva

    response = labels_page(ana, ws, step="history")
    again = labels_page(ana, ws, step="history")

    assert "1 asignaciones nuevas" in response.text
    assert "0 asignaciones nuevas" in again.text
    result = assigned(ana, ws)
    assert sorted(result[ws["acto"]]) == sorted([user_id(bea), user_id(carlos)])
    assert result[ws["gestion"]] == []


def test_usuario_normal_no_entra_a_labels(make_client, admin_email):  # noqa: F811
    _, bea, _, ws = team(make_client)

    response = labels_page(bea, ws)

    assert response.status_code in (302, 303)
