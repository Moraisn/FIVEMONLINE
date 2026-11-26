import "../style/index.scss";
import { MessageComponent, IdComponent } from "./index";
import Button from "@/components/button/button";
import { fetchNui } from "@/hook";
import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useT } from "@/i18n";

interface DeathData {
  visible?: boolean;
  timer: number;
  id: number;
}

interface DeathScreenComponentsProps {
  data: DeathData | null;
}

const DeathScreenComponents: React.FC<DeathScreenComponentsProps> = ({ data }) => {
  const t = useT();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportError, setReportError] = useState(false);
  const [report, setReport] = useState("");
  const [selected, setSelected] = useState("");

  const [timer, setTimer] = useState<number>(data?.timer ?? 0);

  useEffect(() => {
    if (typeof data?.timer === "number") {
      setTimer(data.timer);
    }
  }, [data?.timer]);

  const isCounting = useMemo(() => {
    return (data?.visible ?? true) && timer > 0;
  }, [data?.visible, timer]);

  useEffect(() => {
    if (!isCounting) return;

    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 0) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isCounting]);

  const handleSendReport = useCallback(() => {
    if (reportOpen) {
      if (report.trim().split(/\s+/).filter(Boolean).length < 4) {
        setReportError(true);
        return;
      }
      if (report.trim().length > 0) {
        fetchNui("nui:deathscreen:send-report", { report: report.trim() });
      }
      setReportOpen(false);
      setReportError(false);
      setSelected("");
      setReport("");
    } else {
      setReportOpen(true);
      setSelected("report");
    }
  }, [reportOpen, report]);

  const secondsToTime = useCallback(() => {
    const total = Math.max(0, Math.floor(timer ?? 0));
    const minutes = Math.floor(total / 60).toString().padStart(2, "0");
    const seconds = (total % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  }, [timer]);

  const handleRespawn = useCallback(() => {
    if (timer <= 0) {
      fetchNui("nui:deathscreen:respawn");
      setSelected("");
      setReportOpen(false);
    }
  }, [timer]);

  const idForDisplay = data?.id ?? 0;

  return (
      <div className="deathscreen">
        <div className="deathscreen__time">
          <h1>{secondsToTime()}</h1>
          <span>{t("deathscreen.timeRemaining")}</span>
        </div>

        <div className="deathscreen__containerCase">
          {/* fw : « Alerter les secours » retiré (pas de service médical joueur) : réapparition à l'hôpital. */}
          <div
              className={`deathscreen__containerCase__Case ${selected === "report" ? "selected" : ""}`}
              onClick={() => {
                setReportOpen((prev) => !prev);
                setSelected("report");
              }}
          >
            <h1>{t("deathscreen.action.makeReport")}</h1>
          </div>

          {reportOpen && (
              <div className="deathscreen__containerCase__CaseReport">
            <textarea
                id="report"
                placeholder={t("deathscreen.report.placeholder")}
                value={report}
                onChange={(e) => setReport(e.target.value)}
            />
                {reportError && <div className="error">{t("deathscreen.report.errorMinWords")}</div>}
                <div className="deathscreen__containerCase__CaseReport__send">
                  <Button
                      color="white"
                      fontWeight={400}
                      fontSize="1.5vh"
                      label={t("deathscreen.report.send")}
                      width="100%"
                      height="100%"
                      callback={handleSendReport}
                  />
                </div>
              </div>
          )}
        </div>

        <div className="deathscreen__button">
          <div
              className="deathscreen__respawn"
              style={{
                background: timer <= 0 ? "linear-gradient(180deg, rgba(42, 189, 83,0.40) 0%, rgba(15, 131, 47,0.50) 100%)" : undefined,
                cursor: timer <= 0 ? "pointer" : "default",
              }}
              onClick={handleRespawn}
          >
            <h1 style={{ fontWeight: timer <= 0 ? 400 : 300 }}> {t("deathscreen.action.respawn")}</h1>
          </div>
        </div>

        <MessageComponent />
        <IdComponent data={{ id: idForDisplay }} />
      </div>
  );
};

export default DeathScreenComponents;
