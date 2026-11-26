import { useT } from "@/i18n";

const MessageComponent: React.FC = () => {
    const t = useT();

    return (
        <div className='messagecontainer'>
            <h1>{t("deathscreen.message.youAre")}<span> {t("deathscreen.message.unconscious")}</span></h1>
        </div>

    );
};

export default MessageComponent;