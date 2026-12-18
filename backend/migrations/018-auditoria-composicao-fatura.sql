CREATE FUNCTION auditar_composicao_fatura() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 anterior bigint;
 posterior bigint;
 documento bigint;
 familia bigint;
 responsavel bigint;
 ciclo bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN
   anterior:=OLD.fatura_id;
   documento:=OLD.documento_id;
   familia:=OLD.grupo_id;
 END IF;
 IF TG_OP<>'DELETE' THEN
   posterior:=NEW.fatura_id;
   documento:=NEW.documento_id;
   familia:=NEW.grupo_id;
 END IF;
 IF (anterior IS NULL AND posterior IS NULL) OR
    (TG_OP='UPDATE' AND anterior IS NOT DISTINCT FROM posterior AND OLD.valor=NEW.valor AND OLD.cancelado=NEW.cancelado) THEN
   RETURN NULL;
 END IF;
 responsavel:=nullif(current_setting('monetta.usuario',true),'')::bigint;
 IF responsavel IS NULL THEN
   SELECT o.criado_por INTO responsavel FROM lancamentos_financeiros d
     JOIN operacoes_financeiras o ON o.id=d.operacao_id WHERE d.id=documento;
 END IF;
 FOR ciclo IN SELECT DISTINCT id FROM unnest(ARRAY[anterior,posterior]) AS ids(id) WHERE id IS NOT NULL LOOP
   IF responsavel IS NOT NULL THEN
     INSERT INTO auditoria(usuario_id,grupo_id,operacao,alvo,detalhes)
       VALUES(responsavel,familia,'composicao_fatura',ciclo,
       jsonb_build_object('fatura_id',ciclo,'documento_id',documento,'alteracao',TG_OP,
         'antes',CASE WHEN TG_OP<>'INSERT' THEN jsonb_build_object('fatura_id',anterior,'valor',OLD.valor,'cancelado',OLD.cancelado) END,
         'depois',CASE WHEN TG_OP<>'DELETE' THEN jsonb_build_object('fatura_id',posterior,'valor',NEW.valor,'cancelado',NEW.cancelado) END));
   END IF;
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER auditar_composicao_fatura AFTER INSERT OR UPDATE OR DELETE ON parcelas
 FOR EACH ROW EXECUTE FUNCTION auditar_composicao_fatura();
