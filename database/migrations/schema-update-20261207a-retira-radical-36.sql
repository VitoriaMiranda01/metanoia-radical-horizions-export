-- Retira a opcao "RADICAL 36" do formulario de acampante (07/12/2026, Patrick)
--
-- A opcao saiu das telas. No banco a linha fica com 0 fichas, e FIXA, de
-- proposito: "RADICAL 36" nao e igreja cadastrada, e o que nao e igreja e nao
-- tem linha fica SEM limite (_acampantes_verificar_limite_igreja). Apagar a
-- linha (ou deixa-la sair na virada) liberaria uma pagina antiga aberta no
-- celular. Organizador logado continua passando pela trava.

insert into public.limites_igrejas (igreja, limite_maximo, fixo)
values ('RADICAL 36', 0, true)
on conflict (igreja) do update set limite_maximo = 0, fixo = true,
                                   updated_at = timezone('utc'::text, now());
